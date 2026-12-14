"""Free public-source Social Buzz ingestion for Evenbuzz.

Uses public read endpoints:
  - Bluesky AppView (AT Protocol) ``app.bsky.feed.searchPosts``
  - Mastodon public hashtag timelines (public instances)
  - Google News RSS for public web mentions
  - Optional Apify Instagram actor when ``APIFY_TOKEN`` is configured

No anti-bot bypass, no private endpoints, and no synthetic posts. If a source
fails, the error is reported to the UI instead of being replaced with fake data.
"""
from __future__ import annotations

import html
import logging
import os
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

import httpx
from bs4 import BeautifulSoup

logger = logging.getLogger(__name__)

BLUESKY_API = "https://api.bsky.app"
MASTODON_INSTANCES = ("mastodon.social", "mastodon.online", "fosstodon.org")
APIFY_ACTOR = "RB9HEZitC8hIUXAha"  # apify/instagram-api-scraper
SUPPORTED_SOURCES = {"bluesky", "mastodon", "web", "instagram"}
_instagram_cache: Dict[str, Dict[str, Any]] = {}
USER_AGENT = "EvenbuzzSocialBuzz/1.0 (public event analytics)"
PLACEHOLDER_AVATAR = (
    "data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' "
    "width='64' height='64'%3E%3Crect width='64' height='64' rx='32' fill='%234F46E5'/%3E"
    "%3Ctext x='32' y='42' font-size='28' text-anchor='middle' fill='white' "
    "font-family='sans-serif'%3E%3F%3C/text%3E%3C/svg%3E"
)


def _avatar(name: str, url: Optional[str] = None) -> str:
    if url and url.startswith("http"):
        return url
    initial = html.escape((name or "?").strip()[:1].upper() or "?")
    svg = (
        "<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'>"
        "<rect width='64' height='64' rx='32' fill='#4F46E5'/>"
        f"<text x='32' y='42' font-size='28' text-anchor='middle' fill='white' "
        f"font-family='sans-serif'>{initial}</text></svg>"
    )
    return "data:image/svg+xml;charset=utf-8," + urllib.parse.quote(svg)


def _time_ago(iso_value: str) -> str:
    if not iso_value:
        return "Recent"
    try:
        raw = iso_value.replace("Z", "+00:00")
        moment = datetime.fromisoformat(raw)
        if moment.tzinfo is None:
            moment = moment.replace(tzinfo=timezone.utc)
        minutes = max(0, int((datetime.now(timezone.utc) - moment).total_seconds() // 60))
        if minutes < 1:
            return "Just now"
        if minutes < 60:
            return f"{minutes}m ago"
        hours = minutes // 60
        if hours < 24:
            return f"{hours}h ago"
        return f"{hours // 24}d ago"
    except (ValueError, TypeError):
        return "Recent"


class SocialBuzzScraper:
    """Fetches public posts from supported social and news sources."""

    async def scrape_hashtag_posts(
        self,
        hashtag: str,
        limit: int = 15,
        platforms: Optional[List[str]] = None,
        **_: Any,
    ) -> Dict[str, Any]:
        query = (hashtag or "").strip()
        tag = query.lstrip("#")
        if not tag:
            return self._empty(query, ["A hashtag or search term is required."])

        requested = platforms if platforms is not None else sorted(SUPPORTED_SOURCES)
        selected = {source.strip().lower() for source in requested if isinstance(source, str)}
        errors = [f"Unsupported source: {source}" for source in sorted(selected - SUPPORTED_SOURCES)]
        selected &= SUPPORTED_SOURCES
        if not selected:
            return self._empty(query, errors or ["No supported source selected."])

        per_source = max(1, min(10, (limit or 10) // len(selected)))
        results: List[Dict[str, Any]] = []
        sources: List[str] = []

        if "bluesky" in selected:
            bluesky = await self._fetch_bluesky(query, per_source)
            if bluesky:
                results.extend(bluesky)
                sources.append("bluesky")
            else:
                errors.append("Bluesky: no public posts found")

        if "mastodon" in selected:
            mastodon = await self._fetch_mastodon(tag, per_source)
            if mastodon:
                results.extend(mastodon)
                sources.append("mastodon")
            else:
                errors.append("Mastodon: no public posts found")

        if "web" in selected:
            web = await self._fetch_news(query, per_source)
            if web:
                results.extend(web)
                sources.append("web-rss")
            else:
                errors.append("Google News: no public mentions found")

        if "instagram" in selected:
            if os.getenv("APIFY_TOKEN", "").strip():
                instagram = await self._fetch_instagram_apify(tag, per_source)
                if instagram:
                    results.extend(instagram)
                    sources.append("instagram")
                else:
                    errors.append("Instagram: no new posts found")
            else:
                errors.append("Instagram: APIFY_TOKEN is not configured")

        seen = set()
        unique_posts = []
        for post in results:
            key = (post["platform"], post["content"][:80].lower())
            if key in seen:
                continue
            seen.add(key)
            unique_posts.append(post)

        unique_posts.sort(
            key=lambda p: p["likes"] + p["reposts"] + p["comments"],
            reverse=True,
        )
        unique_posts = unique_posts[: max(1, limit)]

        for post in unique_posts[:3]:
            post["isTopPost"] = True

        return {
            "query": hashtag,
            "total_scraped": len(unique_posts),
            "sources": sources,
            "engine": "public-apis",
            "metrics": self._calculate_metrics(unique_posts),
            "posts": unique_posts,
            "errors": errors,
            "scraped_at": datetime.now(timezone.utc).isoformat(),
        }

    def _empty(self, query: str, errors: List[str]) -> Dict[str, Any]:
        return {
            "query": query,
            "total_scraped": 0,
            "sources": [],
            "engine": "public-apis",
            "metrics": self._calculate_metrics([]),
            "posts": [],
            "errors": errors,
            "scraped_at": datetime.now(timezone.utc).isoformat(),
        }

    async def _fetch_bluesky(self, query: str, limit: int) -> List[Dict[str, Any]]:
        posts: List[Dict[str, Any]] = []
        clean = query.lstrip("#")
        try:
            async with httpx.AsyncClient(timeout=8.0, headers={"User-Agent": USER_AGENT}) as client:
                resp = await client.get(
                    f"{BLUESKY_API}/xrpc/app.bsky.feed.searchPosts",
                    params={"q": clean, "limit": limit},
                )
                if resp.status_code != 200:
                    logger.warning("Bluesky search returned %s", resp.status_code)
                    return posts
                items = resp.json().get("posts", [])
        except (httpx.HTTPError, ValueError) as exc:
            logger.warning("Bluesky fetch failed: %s", exc)
            return posts

        for item in items:
            record = item.get("record") or {}
            author = item.get("author") or {}
            text = str(record.get("text", "")).strip()
            if len(text) < 8:
                continue
            name = author.get("displayName") or author.get("handle") or "Bluesky user"
            handle = "@" + str(author.get("handle", "user"))
            posts.append({
                "id": f"bsky-{item.get('cid') or item.get('uri', len(posts))}",
                "platform": "bluesky",
                "author": name,
                "handle": handle,
                "avatar": _avatar(name, author.get("avatar")),
                "timeAgo": _time_ago(item.get("indexedAt") or record.get("createdAt", "")),
                "content": text[:500],
                "likes": int(item.get("likeCount") or 0),
                "reposts": int(item.get("repostCount") or 0),
                "comments": int(item.get("replyCount") or 0),
                "sentiment": self._quick_sentiment(text),
                "isTopPost": False,
                "quoteWorthy": len(text) > 40,
                "theme": self._theme(text, clean),
                "source": "bluesky-live",
            })
        return posts

    async def _fetch_mastodon(self, tag: str, limit: int) -> List[Dict[str, Any]]:
        for instance in MASTODON_INSTANCES:
            posts: List[Dict[str, Any]] = []
            try:
                async with httpx.AsyncClient(timeout=8.0, headers={"User-Agent": USER_AGENT}) as client:
                    resp = await client.get(
                        f"https://{instance}/api/v1/timelines/tag/{urllib.parse.quote(tag)}",
                        params={"limit": limit},
                    )
                    if resp.status_code != 200:
                        continue
                    statuses = resp.json()
            except (httpx.HTTPError, ValueError) as exc:
                logger.warning("Mastodon %s failed: %s", instance, exc)
                continue

            for status in statuses:
                account = status.get("account") or {}
                text = BeautifulSoup(str(status.get("content", "")), "html.parser").get_text(" ", strip=True)
                if len(text) < 8:
                    continue
                name = account.get("display_name") or account.get("username") or "Mastodon user"
                handle = "@" + str(account.get("acct", "user"))
                posts.append({
                    "id": f"mastodon-{status.get('id', len(posts))}",
                    "platform": "mastodon",
                    "author": name,
                    "handle": handle,
                    "avatar": _avatar(name, account.get("avatar")),
                    "timeAgo": _time_ago(status.get("created_at", "")),
                    "content": text[:500],
                    "likes": int(status.get("favourites_count") or 0),
                    "reposts": int(status.get("reblogs_count") or 0),
                    "comments": int(status.get("replies_count") or 0),
                    "sentiment": self._quick_sentiment(text),
                    "isTopPost": False,
                    "quoteWorthy": len(text) > 40,
                    "theme": self._theme(text, tag),
                    "source": "mastodon-live",
                })
            return posts
        return []

    async def _fetch_news(self, query: str, limit: int) -> List[Dict[str, Any]]:
        posts: List[Dict[str, Any]] = []
        url = "https://news.google.com/rss/search"
        try:
            async with httpx.AsyncClient(timeout=8.0, headers={"User-Agent": USER_AGENT}) as client:
                resp = await client.get(url, params={"q": query, "hl": "en-US", "gl": "US", "ceid": "US:en"})
                if resp.status_code != 200:
                    return posts
                root = ET.fromstring(resp.content)
        except (httpx.HTTPError, ET.ParseError) as exc:
            logger.warning("Google News fetch failed: %s", exc)
            return posts

        for idx, item in enumerate(root.findall(".//item")[:limit]):
            title = (item.findtext("title") or "").strip()
            if len(title) < 8:
                continue
            source = (item.findtext("source") or "News Wire").strip()
            posts.append({
                "id": f"news-{idx}-{abs(hash(title)) % 100000}",
                "platform": "web",
                "author": source,
                "handle": "@" + source.lower().replace(" ", ""),
                "avatar": _avatar(source),
                "timeAgo": _time_ago((item.findtext("pubDate") or "").strip()),
                "content": title[:500],
                "likes": 0,
                "reposts": 0,
                "comments": 0,
                "sentiment": self._quick_sentiment(title),
                "isTopPost": False,
                "quoteWorthy": len(title) > 40,
                "theme": "News Coverage",
                "source": "live-web-rss",
            })
        return posts

    async def _fetch_instagram_apify(self, tag: str, limit: int = 5) -> List[Dict[str, Any]]:
        """Fetch live Instagram posts via Apify Instagram API Scraper actor."""
        clean_tag = tag.lstrip("#")
        now = datetime.now(timezone.utc)

        # Check cache (10 min TTL)
        cached = _instagram_cache.get(clean_tag)
        if cached and (now - cached.get("time", now)).total_seconds() < 600:
            return cached.get("posts", [])[:limit]

        posts: List[Dict[str, Any]] = []
        token = os.getenv("APIFY_TOKEN", "").strip()
        if not token:
            return posts

        try:
            # Run Apify Actor with direct tag search
            run_url = f"https://api.apify.com/v2/acts/{APIFY_ACTOR}/run-sync-get-dataset-items?timeout=15"
            payload = {
                "directUrls": [f"https://www.instagram.com/explore/tags/{clean_tag}/"],
                "resultsType": "posts",
                "resultsLimit": limit,
            }
            async with httpx.AsyncClient(
                timeout=18.0,
                headers={"Authorization": f"Bearer {token}"},
            ) as client:
                resp = await client.post(run_url, json=payload)
                if resp.status_code in (200, 201):
                    raw_items = resp.json()
                    if isinstance(raw_items, list):
                        for idx, item in enumerate(raw_items):
                            caption = item.get("caption") or item.get("text") or ""
                            if not caption.strip():
                                continue
                            author = item.get("ownerFullName") or item.get("ownerUsername") or f"instagram_user_{idx+1}"
                            handle = "@" + (item.get("ownerUsername") or f"ig_guest_{idx+1}")
                            posts.append({
                                "id": f"ig-{item.get('id') or item.get('shortCode') or idx}",
                                "platform": "instagram",
                                "author": author,
                                "handle": handle,
                                "avatar": _avatar(author, item.get("ownerProfilePicUrl")),
                                "timeAgo": _time_ago(item.get("timestamp") or ""),
                                "content": caption[:500],
                                "mediaUrl": item.get("displayUrl") or item.get("thumbnailUrl") or (item.get("images") or [None])[0],
                                "likes": int(item.get("likesCount") or item.get("likes") or 0),
                                "reposts": 0,
                                "comments": int(item.get("commentsCount") or item.get("comments") or 0),
                                "sentiment": self._quick_sentiment(caption),
                                "isTopPost": False,
                                "quoteWorthy": len(caption) > 30,
                                "theme": self._theme(caption or "vibe", clean_tag),
                                "source": "instagram-apify",
                            })
        except Exception as exc:
            logger.warning("Apify Instagram fetch failed or timed out: %s", exc)

        if posts:
            _instagram_cache[clean_tag] = {"time": now, "posts": posts}
        return posts

    @staticmethod
    def _theme(text: str, tag: str) -> str:
        lower = text.lower()
        themes = (
            ("queue & entry", ("queue", "entry", "gate", "line", "wait", "ingress")),
            ("sound & production", ("sound", "audio", "bass", "stage", "lighting", "production")),
            ("food & beverage", ("food", "beer", "bar", "drink", "concourse")),
            ("atmosphere & crowd", ("crowd", "vibe", "atmosphere", "people", "energy")),
        )
        for label, words in themes:
            if any(word in lower for word in words):
                return label
        return f"#{tag} mentions"

    @staticmethod
    def _quick_sentiment(text: str) -> str:
        lower = text.lower()
        positive = ("love", "amazing", "great", "best", "smooth", "awesome", "perfect", "highlight", "incredible", "brilliant")
        negative = ("slow", "wait", "crowded", "terrible", "bad", "issue", "bottleneck", "worst", "fail", "stuck", "delay", "broken", "disappointed")
        pos = sum(1 for word in positive if word in lower)
        neg = sum(1 for word in negative if word in lower)
        if pos > neg:
            return "positive"
        if neg > pos:
            return "negative"
        return "neutral"

    @staticmethod
    def _calculate_metrics(posts: List[Dict[str, Any]]) -> Dict[str, Any]:
        total = len(posts)
        if total == 0:
            return {
                "totalMentions": 0,
                "potentialReach": 0,
                "engagementRate": 0,
                "sentiment": {"positivePct": 0, "neutralPct": 0, "negativePct": 0},
                "topPostsCount": 0,
            }

        pos = sum(1 for p in posts if p.get("sentiment") == "positive")
        neg = sum(1 for p in posts if p.get("sentiment") == "negative")
        neutral = total - pos - neg
        interactions = sum(
            int(p.get("likes", 0)) + int(p.get("reposts", 0)) + int(p.get("comments", 0))
            for p in posts
        )
        return {
            "totalMentions": total,
            "potentialReach": interactions,
            "engagementRate": round(interactions / total, 1),
            "sentiment": {
                "positivePct": round(pos / total * 100),
                "neutralPct": round(neutral / total * 100),
                "negativePct": round(neg / total * 100),
            },
            "topPostsCount": sum(1 for p in posts if p.get("isTopPost")),
        }


scraper_service = SocialBuzzScraper()
