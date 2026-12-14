import os
import unittest
from unittest.mock import AsyncMock, Mock, patch

from backend.app.services.scrapfly_service import (
    SocialBuzzScraper,
    _instagram_cache,
)


class SocialBuzzScraperTests(unittest.IsolatedAsyncioTestCase):
    async def test_source_selection_fetches_only_requested_sources(self):
        scraper = SocialBuzzScraper()
        with (
            patch.object(scraper, "_fetch_bluesky", new_callable=AsyncMock) as bluesky,
            patch.object(scraper, "_fetch_mastodon", new_callable=AsyncMock) as mastodon,
            patch.object(scraper, "_fetch_news", new_callable=AsyncMock) as news,
        ):
            bluesky.return_value = [{
                "id": "bsky-1",
                "platform": "bluesky",
                "content": "A real public event mention",
                "likes": 1,
                "reposts": 0,
                "comments": 0,
            }]

            result = await scraper.scrape_hashtag_posts(
                "Festival", limit=3, platforms=["bluesky"]
            )

        bluesky.assert_awaited_once_with("Festival", 3)
        mastodon.assert_not_awaited()
        news.assert_not_awaited()
        self.assertEqual(result["sources"], ["bluesky"])
        self.assertEqual(result["total_scraped"], 1)

    async def test_instagram_without_token_reports_unavailable_without_posts(self):
        scraper = SocialBuzzScraper()
        with patch.dict(os.environ, {"APIFY_TOKEN": ""}):
            result = await scraper.scrape_hashtag_posts(
                "Festival", platforms=["instagram"]
            )

        self.assertEqual(result["posts"], [])
        self.assertIn("Instagram: APIFY_TOKEN is not configured", result["errors"])

    async def test_google_news_rss_is_parsed_without_optional_xml_parser(self):
        response = AsyncMock()
        response.status_code = 200
        response.content = (
            b'<?xml version="1.0"?><rss><channel><item>'
            b'<title>Festival organizers announce new safety measures</title>'
            b'<source>Example News</source>'
            b'<pubDate>Sat, 13 Dec 2026 10:00:00 GMT</pubDate>'
            b'</item></channel></rss>'
        )
        client = AsyncMock()
        client.__aenter__.return_value = client
        client.get.return_value = response

        with patch(
            "backend.app.services.scrapfly_service.httpx.AsyncClient",
            return_value=client,
        ):
            posts = await SocialBuzzScraper()._fetch_news("festival", 5)

        self.assertEqual(len(posts), 1)
        self.assertEqual(posts[0]["author"], "Example News")
        self.assertEqual(posts[0]["source"], "live-web-rss")

    async def test_apify_uses_bearer_auth_and_never_puts_token_in_url(self):
        response = Mock()
        response.status_code = 200
        response.json.return_value = [{
            "id": "post-1",
            "caption": "A public event post",
            "ownerUsername": "event_guest",
        }]
        client = AsyncMock()
        client.__aenter__.return_value = client
        client.post.return_value = response
        _instagram_cache.clear()

        with (
            patch.dict(os.environ, {"APIFY_TOKEN": "unit-test-token"}),
            patch(
                "backend.app.services.scrapfly_service.httpx.AsyncClient",
                return_value=client,
            ) as async_client,
        ):
            posts = await SocialBuzzScraper()._fetch_instagram_apify(
                "Festival", limit=3
            )

        self.assertEqual(len(posts), 1)
        self.assertEqual(posts[0]["source"], "instagram-apify")
        call_kwargs = async_client.call_args.kwargs
        self.assertEqual(
            call_kwargs["headers"]["Authorization"], "Bearer unit-test-token"
        )
        request_url = client.post.await_args.args[0]
        self.assertNotIn("unit-test-token", request_url)
        self.assertNotIn("token=", request_url)
        _instagram_cache.clear()


if __name__ == "__main__":
    unittest.main()
