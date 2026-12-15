import { useState, useEffect, useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Image as ImageIcon, Sparkles, Plus, Star, CheckCircle2, Trash2, Download, Search, Check, FileBarChart, Layers, Upload, Link2, Camera, Video, Tag, X } from 'lucide-react';
import Topbar from '../components/Topbar';
import {
  getEventGallery,
  saveGalleryItem,
  deleteGalleryItem,
  toggleGalleryReportInclusion,
  toggleGalleryHighlight,
  getPortfolioEvents
} from '../lib/eventOperationsService';

const CATEGORIES = [
  'All',
  'Stage & Production',
  'Entrance & Flow',
  'Drone & Aerial',
  'VIP & Hospitality',
  'Crowd & Atmosphere',
  'Sponsor Activation',
];

export default function Gallery({ sidebarOpen, setSidebarOpen }) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const eventParam = searchParams.get('event');

  const [gallery, setGallery] = useState([]);
  const [portfolioEvents, setPortfolioEvents] = useState([]);
  const [operationError, setOperationError] = useState('');
  const [selectedEvent, setSelectedEvent] = useState(eventParam || 'All Events');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [onlyStarred, setOnlyStarred] = useState(false);
  const [onlyInReport, setOnlyInReport] = useState(false);
  const [_viewMode, _setViewMode] = useState('grid'); // 'grid' | 'masonry'

  // Modals & UI states
  const [lightboxItem, setLightboxItem] = useState(null);
  const [showUploadModal, setShowUploadModal] = useState(false);
  const [itemToDelete, setItemToDelete] = useState(null);
  const [toastMessage, setToastMessage] = useState(null);

  // New Media Form State
  const [uploadForm, setUploadForm] = useState({
    title: '',
    eventName: '',
    category: 'Stage & Production',
    type: 'photo',
    url: '',
    author: '',
    authorRole: 'Event Photographer',
    caption: '',
    tag: '#NeonHorizons2026',
    isHighlight: true,
    includeInReport: true,
  });
  const [uploadTab, setUploadTab] = useState('url'); // 'url' | 'file'
  const [filePreview, setFilePreview] = useState(null);
  const [uploadError, setUploadError] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // Available event names
  const availableEvents = useMemo(() => {
    const existing = gallery.map(g => g.eventName).filter(Boolean);
    const set = new Set([...portfolioEvents.map(e => e.name), ...existing]);
    return Array.from(set);
  }, [gallery, portfolioEvents]);

  useEffect(() => {
    loadData();
    getPortfolioEvents()
      .then(setPortfolioEvents)
      .catch(error => setOperationError(`Portfolio events could not be loaded: ${error.message}`));
    const handleUpdate = () => loadData();
    window.addEventListener('evenbuzz:gallery_updated', handleUpdate);
    return () => window.removeEventListener('evenbuzz:gallery_updated', handleUpdate);
  }, []);

  useEffect(() => {
    if (eventParam && eventParam !== selectedEvent) {
      setSelectedEvent(eventParam);
    }
  }, [eventParam, selectedEvent]);

  const loadData = async () => {
    try {
      const data = await getEventGallery();
      setGallery(data);
      setOperationError('');
    } catch (error) {
      setOperationError(`Gallery data could not be loaded: ${error.message}`);
    }
  };

  const showToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3200);
  };

  // Filtered gallery items
  const filteredItems = useMemo(() => {
    return gallery.filter(item => {
      // Event filter
      if (selectedEvent !== 'All Events' && item.eventName !== selectedEvent) {
        return false;
      }
      // Category filter
      if (selectedCategory !== 'All' && item.category !== selectedCategory) {
        return false;
      }
      // Starred filter
      if (onlyStarred && !item.isHighlight) {
        return false;
      }
      // Report filter
      if (onlyInReport && !item.includeInReport) {
        return false;
      }
      // Search query
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchTitle = item.title?.toLowerCase().includes(q);
        const matchAuthor = item.author?.toLowerCase().includes(q);
        const matchCaption = item.caption?.toLowerCase().includes(q);
        const matchTag = item.tag?.toLowerCase().includes(q);
        if (!matchTitle && !matchAuthor && !matchCaption && !matchTag) {
          return false;
        }
      }
      return true;
    });
  }, [gallery, selectedEvent, selectedCategory, onlyStarred, onlyInReport, searchQuery]);

  // Counts
  const stats = useMemo(() => {
    const currentEventItems = selectedEvent === 'All Events' ? gallery : gallery.filter(i => i.eventName === selectedEvent);
    const total = currentEventItems.length;
    const highlights = currentEventItems.filter(i => i.isHighlight).length;
    const inReport = currentEventItems.filter(i => i.includeInReport).length;
    return { total, highlights, inReport };
  }, [gallery, selectedEvent]);

  // Handlers
  const handleToggleReport = async (e, item) => {
    e.stopPropagation();
    try {
      await toggleGalleryReportInclusion(item.id);
      await loadData();
      showToast(item.includeInReport ? `Removed "${item.title}" from Client Report` : `Added "${item.title}" to Client Report highlights`);
    } catch (error) {
      setOperationError(`Gallery item could not be updated: ${error.message}`);
    }
  };

  const handleToggleStar = async (e, item) => {
    e.stopPropagation();
    try {
      await toggleGalleryHighlight(item.id);
      await loadData();
      showToast(item.isHighlight ? `Unstarred "${item.title}"` : `Starred "${item.title}" as key event highlight`);
    } catch (error) {
      setOperationError(`Gallery item could not be updated: ${error.message}`);
    }
  };

  const confirmDeleteItem = async (id) => {
    try {
      await deleteGalleryItem(id);
      await loadData();
      setItemToDelete(null);
      if (lightboxItem?.id === id) setLightboxItem(null);
      showToast('Media removed from event gallery');
    } catch (error) {
      setOperationError(`Gallery item could not be deleted: ${error.message}`);
    }
  };

// Canvas image compressor to keep photos safely under backend 1MB payload limit
function compressImage(file, maxWidth = 1200, maxHeight = 800, quality = 0.78) {
  const MAX_DATA_URL_CHARS = 650_000;
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
        if (height > maxHeight) {
          width = Math.round((width * maxHeight) / height);
          height = maxHeight;
        }
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d');
        let scale = 1;
        let q = quality;
        let dataUrl = '';
        for (let attempt = 0; attempt < 5; attempt++) {
          canvas.width = Math.max(1, Math.round(width * scale));
          canvas.height = Math.max(1, Math.round(height * scale));
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          dataUrl = canvas.toDataURL('image/jpeg', q);
          if (dataUrl.length <= MAX_DATA_URL_CHARS) break;
          q = Math.max(0.4, q - 0.12);
          scale *= 0.8;
        }
        if (dataUrl.length > 850_000) {
          reject(new Error('Compressed image still exceeds upload size limit. Please choose a smaller image or Web URL.'));
          return;
        }
        resolve(dataUrl);
      };
      img.onerror = () => reject(new Error('Could not decode image file.'));
      img.src = e.target.result;
    };
    reader.onerror = () => reject(new Error('Could not read selected file.'));
    reader.readAsDataURL(file);
  });
}

  const [isCompressing, setIsCompressing] = useState(false);

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (file) {
      setIsCompressing(true);
      setUploadError('');
      try {
        const compressed = await compressImage(file);
        setFilePreview(compressed);
        setUploadForm(prev => ({ ...prev, url: compressed }));
      } catch (err) {
        setFilePreview(null);
        setUploadForm(prev => ({ ...prev, url: '' }));
        setUploadError(err.message || 'Image could not be processed. Try a smaller file or Web URL.');
      } finally {
        setIsCompressing(false);
      }
    }
  };

  const handleSaveNewMedia = async (e) => {
    e.preventDefault();
    setUploadError('');
    if (!uploadForm.title.trim()) {
      setUploadError('Please provide a title for this highlight.');
      return;
    }
    const finalUrl = uploadTab === 'file' ? filePreview : uploadForm.url.trim();
    if (!finalUrl) {
      setUploadError('Please upload an image file or provide a valid image URL.');
      return;
    }

    const resolvedEventName = uploadForm.eventName.trim() || availableEvents[0] || '';
    const newItem = {
      ...uploadForm,
      url: finalUrl,
      eventName: resolvedEventName,
      author: uploadForm.author.trim(),
      caption: uploadForm.caption.trim() || uploadForm.title,
      tag: uploadForm.tag.trim()
        ? (uploadForm.tag.trim().startsWith('#') ? uploadForm.tag.trim() : `#${uploadForm.tag.trim()}`)
        : '',
    };

    setIsSaving(true);
    try {
      await saveGalleryItem(newItem);
      await loadData();
    } catch (error) {
      const msg = error?.message || 'Unknown error';
      setUploadError(`Media could not be saved: ${msg}`);
      setOperationError(`Media could not be saved: ${msg}`);
      return;
    } finally {
      setIsSaving(false);
    }
    setShowUploadModal(false);
    setFilePreview(null);

    // Switch view to this event so user sees the newly added photo immediately
    if (selectedEvent !== 'All Events' && selectedEvent !== newItem.eventName) {
      setSelectedEvent(newItem.eventName);
      setSearchParams({ event: newItem.eventName });
    }

    // Reset filters that could hide the new photo
    setSelectedCategory('All');
    setSearchQuery('');
    setOnlyStarred(false);
    setOnlyInReport(false);

    setUploadForm({
      title: '',
      eventName: '',
      category: 'Stage & Production',
      type: 'photo',
      url: '',
      author: '',
      authorRole: 'Event Photographer',
      caption: '',
      tag: '',
      isHighlight: true,
      includeInReport: true,
    });
    showToast('New highlight successfully added to gallery!');
  };

  const handleGoToReportBuilder = () => {
    navigate('/report-builder');
  };

  return (
    <div className="page-shell">
      <Topbar
        title="Event Media Gallery & Highlights"
        subtitle="Manage photo and video highlights, curate visual proof of operations, and select assets for Client Reports"
        onRefresh={loadData}
        onToggleSidebar={() => setSidebarOpen(!sidebarOpen)}
        sidebarOpen={sidebarOpen}
      />

      <div className="page-body">
        {operationError && <div role="alert" className="alert alert-danger">{operationError}</div>}
        {/* ── METRIC STATS BANNER ── */}
        <div style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: 16,
          marginBottom: 20,
        }}>
          <div className="eb-stat-card" style={{ background: '#FFFFFF', borderRadius: 16, padding: '18px 20px', border: '1px solid #E6E8F0', display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: '#EEF2FF', color: '#4F46E5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <ImageIcon size={22} />
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Total Event Media
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0F172A', lineHeight: 1.2 }}>
                {stats.total} <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#94A3B8' }}>Assets</span>
              </div>
            </div>
          </div>

          <div className="eb-stat-card" style={{ background: '#FFFFFF', borderRadius: 16, padding: '18px 20px', border: '1px solid #E6E8F0', display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: '#FEF3C7', color: '#D97706', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Star size={22} fill="#F59E0B" />
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Starred Highlights
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#0F172A', lineHeight: 1.2 }}>
                {stats.highlights} <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#D97706' }}>Featured</span>
              </div>
            </div>
          </div>

          <div className="eb-stat-card" style={{ background: '#FFFFFF', borderRadius: 16, padding: '18px 20px', border: '1px solid #E6E8F0', display: 'flex', alignItems: 'center', gap: 14 }}>
            <div style={{ width: 44, height: 44, borderRadius: 12, background: '#D1FAE5', color: '#059669', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <CheckCircle2 size={22} />
            </div>
            <div>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                In Client Report
              </div>
              <div style={{ fontSize: '1.5rem', fontWeight: 800, color: '#059669', lineHeight: 1.2 }}>
                {stats.inReport} <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748B' }}>Ready</span>
              </div>
            </div>
          </div>

          <div className="eb-stat-card" style={{ background: 'linear-gradient(135deg, #4F46E5, #6366F1)', borderRadius: 16, padding: '18px 20px', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div>
              <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', opacity: 0.85 }}>
                Report Pipeline
              </div>
              <div style={{ fontSize: '1.1rem', fontWeight: 800, marginTop: 2 }}>
                Sync With Report
              </div>
              <div style={{ fontSize: '0.75rem', opacity: 0.9, marginTop: 2 }}>
                Selected photos auto-inject into debrief
              </div>
            </div>
            <button
              onClick={handleGoToReportBuilder}
              style={{
                background: 'rgba(255,255,255,0.2)', border: '1px solid rgba(255,255,255,0.4)',
                color: 'white', padding: '8px 14px', borderRadius: 10, fontWeight: 700,
                fontSize: '0.76rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6,
                backdropFilter: 'blur(4px)', transition: 'all 0.2s',
              }}
            >
              <FileBarChart size={14} /> Open Report
            </button>
          </div>
        </div>

        {/* ── TOP CONTROL & FILTER BAR ── */}
        <div style={{
          background: '#FFFFFF', borderRadius: 16, border: '1px solid #E6E8F0',
          padding: '18px 22px', marginBottom: 20, boxShadow: '0 2px 8px rgba(0,0,0,0.02)',
          display: 'flex', flexDirection: 'column', gap: 14,
        }}>
          {/* Row 1: Event selector, search bar, and primary action buttons */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 14 }}>
            {/* Event selector */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <label style={{ fontSize: '0.82rem', fontWeight: 800, color: '#1E293B', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Layers size={16} color="#4F46E5" /> Event:
              </label>
              <select
                value={selectedEvent}
                onChange={e => {
                  setSelectedEvent(e.target.value);
                  setSearchParams(e.target.value === 'All Events' ? {} : { event: e.target.value });
                }}
                style={{
                  padding: '8px 14px', borderRadius: 10, border: '1px solid #CBD5E1',
                  fontSize: '0.84rem', fontWeight: 700, color: '#0F172A',
                  background: '#F8FAFC', outline: 'none', cursor: 'pointer',
                  minWidth: 260, maxWidth: 360,
                }}
              >
                <option value="All Events">All Events ({gallery.length} Photos)</option>
                {availableEvents.map(evt => (
                  <option key={evt} value={evt}>{evt}</option>
                ))}
              </select>
            </div>

            {/* Search Bar */}
            <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 380 }}>
              <Search size={15} color="#94A3B8" style={{ position: 'absolute', left: 12, top: '50%', transform: 'translateY(-50%)' }} />
              <input
                type="text"
                placeholder="Search highlights, tags, authors..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                style={{
                  width: '100%', padding: '8px 14px 8px 34px', borderRadius: 10,
                  border: '1px solid #CBD5E1', fontSize: '0.82rem', outline: 'none',
                  background: '#F8FAFC',
                }}
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  style={{ position: 'absolute', right: 10, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'none', cursor: 'pointer', color: '#94A3B8' }}
                >
                  ✕
                </button>
              )}
            </div>

            {/* Action buttons */}
            <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
              <button
                onClick={() => {
                  setUploadError('');
                  setUploadForm(prev => ({
                    ...prev,
                    eventName: selectedEvent !== 'All Events' ? selectedEvent : (availableEvents[0] || ''),
                  }));
                  setShowUploadModal(true);
                }}
                style={{
                  background: '#4F46E5', color: 'white', border: 'none',
                  padding: '9px 18px', borderRadius: 10, fontWeight: 700, fontSize: '0.82rem',
                  display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer',
                  boxShadow: '0 4px 12px rgba(79, 70, 229, 0.25)',
                }}
              >
                <Plus size={16} /> Upload Highlight
              </button>

            </div>
          </div>

          {/* Row 2: Category Chips & Filter Toggles */}
          <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 12, borderTop: '1px solid #F1F5F9', paddingTop: 12 }}>
            {/* Category pills */}
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
              <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#64748B', marginRight: 4 }}>Filter:</span>
              {CATEGORIES.map(cat => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  style={{
                    padding: '5px 12px', borderRadius: 99, fontSize: '0.74rem', fontWeight: 700,
                    border: '1px solid',
                    borderColor: selectedCategory === cat ? '#4F46E5' : '#E2E8F0',
                    background: selectedCategory === cat ? '#EEF2FF' : '#FFFFFF',
                    color: selectedCategory === cat ? '#4F46E5' : '#475569',
                    cursor: 'pointer', transition: 'all 0.15s',
                  }}
                >
                  {cat}
                </button>
              ))}
            </div>

            {/* Quick toggles */}
            <div style={{ display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' }}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.78rem', fontWeight: 700, color: '#334155', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={onlyStarred}
                  onChange={e => setOnlyStarred(e.target.checked)}
                  style={{ accentColor: '#D97706', width: 15, height: 15, cursor: 'pointer' }}
                />
                Starred Only ({stats.highlights})
              </label>

              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.78rem', fontWeight: 700, color: '#334155', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={onlyInReport}
                  onChange={e => setOnlyInReport(e.target.checked)}
                  style={{ accentColor: '#059669', width: 15, height: 15, cursor: 'pointer' }}
                />
                In Report Only ({stats.inReport})
              </label>
            </div>
          </div>
        </div>

        {/* ── PHOTO & VIDEO GALLERY GRID ── */}
        {filteredItems.length === 0 ? (
          <div style={{
            background: '#FFFFFF', borderRadius: 16, border: '1px solid #E6E8F0',
            padding: '60px 20px', textAlign: 'center', display: 'flex', flexDirection: 'column',
            alignItems: 'center', gap: 12,
          }}>
            <div style={{ width: 64, height: 64, borderRadius: 20, background: '#F1F5F9', color: '#94A3B8', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <ImageIcon size={32} />
            </div>
            <h3 style={{ fontSize: '1.1rem', fontWeight: 800, color: '#0F172A', margin: 0 }}>
              No Media Highlights Found
            </h3>
            <p style={{ fontSize: '0.84rem', color: '#64748B', maxWidth: 440, margin: 0 }}>
              No photos or clips match the current filter criteria for <strong>"{selectedEvent}"</strong>. Try selecting "All Events" or uploading a new highlight.
            </p>
            <button
              onClick={() => {
                setSelectedCategory('All');
                setOnlyStarred(false);
                setOnlyInReport(false);
                setSearchQuery('');
              }}
              style={{
                marginTop: 8, padding: '8px 16px', borderRadius: 10,
                background: '#EEF2FF', color: '#4F46E5', fontWeight: 700,
                fontSize: '0.8rem', border: '1px solid #C7D2FE', cursor: 'pointer',
              }}
            >
              Clear Filters
            </button>
          </div>
        ) : (
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(310px, 1fr))',
            gap: 20,
          }}>
            {filteredItems.map(item => (
              <div
                key={item.id}
                onClick={() => setLightboxItem(item)}
                style={{
                  background: '#FFFFFF', borderRadius: 16, border: '1px solid #E6E8F0',
                  overflow: 'hidden', boxShadow: '0 2px 10px rgba(0,0,0,0.03)',
                  display: 'flex', flexDirection: 'column', cursor: 'pointer',
                  position: 'relative', transition: 'transform 0.2s, box-shadow 0.2s',
                }}
                onMouseEnter={e => {
                  e.currentTarget.style.transform = 'translateY(-4px)';
                  e.currentTarget.style.boxShadow = '0 10px 24px rgba(0,0,0,0.08)';
                }}
                onMouseLeave={e => {
                  e.currentTarget.style.transform = 'none';
                  e.currentTarget.style.boxShadow = '0 2px 10px rgba(0,0,0,0.03)';
                }}
              >
                {/* Image Cover Container */}
                <div style={{ position: 'relative', width: '100%', height: 210, background: '#0F172A' }}>
                  <img
                    src={item.url}
                    alt={item.title}
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    onError={(e) => {
                      e.target.src = 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=800&auto=format&fit=crop&q=80';
                    }}
                  />

                  {/* Gradient bottom overlay */}
                  <div style={{
                    position: 'absolute', bottom: 0, left: 0, right: 0, height: 60,
                    background: 'linear-gradient(to top, rgba(15,23,42,0.85), transparent)',
                    pointerEvents: 'none',
                  }} />

                  {/* Top-Left: In-Report Status Toggle */}
                  <div style={{ position: 'absolute', top: 10, left: 10 }}>
                    <button
                      type="button"
                      onClick={(e) => handleToggleReport(e, item)}
                      title={item.includeInReport ? 'Included in client report highlights (Click to exclude)' : 'Not in report (Click to include)'}
                      style={{
                        display: 'flex', alignItems: 'center', gap: 5,
                        padding: '4px 10px', borderRadius: 99,
                        fontSize: '0.68rem', fontWeight: 800,
                        border: 'none', cursor: 'pointer',
                        background: item.includeInReport ? '#10B981' : 'rgba(15,23,42,0.7)',
                        color: '#FFFFFF', backdropFilter: 'blur(6px)',
                        boxShadow: item.includeInReport ? '0 2px 8px rgba(16,185,129,0.4)' : 'none',
                        transition: 'all 0.15s',
                      }}
                    >
                      {item.includeInReport ? <Check size={12} strokeWidth={3} /> : <Plus size={12} />}
                      {item.includeInReport ? 'In Client Report' : 'Add to Report'}
                    </button>
                  </div>

                  {/* Top-Right: Highlight Star + Type Badge */}
                  <div style={{ position: 'absolute', top: 10, right: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      onClick={(e) => handleToggleStar(e, item)}
                      title={item.isHighlight ? 'Starred Key Highlight' : 'Star as highlight'}
                      style={{
                        width: 30, height: 30, borderRadius: '50%', border: 'none',
                        background: item.isHighlight ? '#FEF3C7' : 'rgba(15,23,42,0.7)',
                        color: item.isHighlight ? '#D97706' : '#FFFFFF',
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        cursor: 'pointer', backdropFilter: 'blur(6px)',
                        boxShadow: item.isHighlight ? '0 2px 8px rgba(245,158,11,0.4)' : 'none',
                        transition: 'all 0.15s',
                      }}
                    >
                      <Star size={14} fill={item.isHighlight ? '#F59E0B' : 'transparent'} />
                    </button>

                    <div style={{
                      background: 'rgba(15,23,42,0.7)', backdropFilter: 'blur(6px)',
                      color: 'white', padding: '4px 8px', borderRadius: 8,
                      fontSize: '0.65rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 4,
                    }}>
                      {item.type === 'video' ? <Video size={11} /> : <ImageIcon size={11} />}
                      {item.type === 'video' ? 'Reel' : 'Photo'}
                    </div>
                  </div>

                  {/* Bottom-left: Category tag over gradient */}
                  <div style={{ position: 'absolute', bottom: 8, left: 12, display: 'flex', gap: 6 }}>
                    <span style={{
                      background: 'rgba(255,255,255,0.92)', color: '#1E293B',
                      fontSize: '0.66rem', fontWeight: 800, padding: '2px 8px',
                      borderRadius: 6, backdropFilter: 'blur(4px)',
                    }}>
                      {item.category}
                    </span>
                  </div>
                </div>

                {/* Card Content Details */}
                <div style={{ padding: '16px', display: 'flex', flexDirection: 'column', flex: 1, justifyContent: 'space-between' }}>
                  <div>
                    {/* Event Pill */}
                    <div style={{ fontSize: '0.7rem', fontWeight: 700, color: '#4F46E5', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                      <Tag size={11} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.eventName}
                      </span>
                    </div>

                    {/* Title */}
                    <h4 style={{ fontSize: '0.92rem', fontWeight: 800, color: '#0F172A', margin: '0 0 6px 0', lineHeight: 1.35 }}>
                      {item.title}
                    </h4>

                    {/* Caption */}
                    <p style={{ fontSize: '0.76rem', color: '#475569', lineHeight: 1.45, margin: '0 0 12px 0' }}>
                      {item.caption}
                    </p>
                  </div>

                  {/* Footer metadata & actions */}
                  <div style={{ borderTop: '1px solid #F1F5F9', paddingTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div>
                      <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#1E293B' }}>
                        {item.author}
                      </div>
                      <div style={{ fontSize: '0.66rem', color: '#64748B' }}>
                        {item.authorRole || 'Event Photographer'}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ fontSize: '0.68rem', fontWeight: 700, color: '#6366F1', background: '#EEF2FF', padding: '2px 6px', borderRadius: 4 }}>
                        {item.tag}
                      </span>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setItemToDelete(item);
                        }}
                        title="Delete photo"
                        style={{
                          border: 'none', background: '#FEE2E2', color: '#EF4444',
                          width: 26, height: 26, borderRadius: 6, display: 'flex',
                          alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
                        }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── LIGHTBOX MODAL ── */}
        {lightboxItem && (
          <div className="eb-modal-backdrop" onClick={() => setLightboxItem(null)}>
            <div
              className="eb-modal-box"
              style={{ maxWidth: 840, padding: 0, overflow: 'hidden', borderRadius: 20 }}
              onClick={e => e.stopPropagation()}
            >
              <div style={{ position: 'relative', maxHeight: '55vh', background: '#090D16', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <img
                  src={lightboxItem.url}
                  alt={lightboxItem.title}
                  style={{ maxWidth: '100%', maxHeight: '55vh', objectFit: 'contain' }}
                />
                <button
                  onClick={() => setLightboxItem(null)}
                  style={{
                    position: 'absolute', top: 14, right: 14, width: 34, height: 34,
                    borderRadius: '50%', background: 'rgba(0,0,0,0.6)', color: 'white',
                    border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}
                >
                  <X size={18} />
                </button>
              </div>

              <div style={{ padding: '22px 26px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 16, marginBottom: 14 }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                      <span style={{ background: '#EEF2FF', color: '#4F46E5', fontSize: '0.72rem', fontWeight: 800, padding: '2px 8px', borderRadius: 99 }}>
                        {lightboxItem.category}
                      </span>
                      <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748B' }}>
                        {lightboxItem.eventName}
                      </span>
                    </div>
                    <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0F172A', margin: 0 }}>
                      {lightboxItem.title}
                    </h2>
                  </div>

                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await toggleGalleryReportInclusion(lightboxItem.id);
                          await loadData();
                        setLightboxItem(prev => ({ ...prev, includeInReport: !prev.includeInReport }));
                        showToast(!lightboxItem.includeInReport ? 'Added to Client Report' : 'Removed from Client Report');
                        } catch (error) {
                          setOperationError(`Gallery item could not be updated: ${error.message}`);
                        }
                      }}
                      style={{
                        padding: '8px 14px', borderRadius: 10, border: 'none',
                        background: lightboxItem.includeInReport ? '#10B981' : '#F1F5F9',
                        color: lightboxItem.includeInReport ? '#FFFFFF' : '#334155',
                        fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6,
                      }}
                    >
                      {lightboxItem.includeInReport ? <Check size={14} /> : <Plus size={14} />}
                      {lightboxItem.includeInReport ? 'In Client Report' : 'Include in Report'}
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await toggleGalleryHighlight(lightboxItem.id);
                          await loadData();
                        setLightboxItem(prev => ({ ...prev, isHighlight: !prev.isHighlight }));
                        showToast(!lightboxItem.isHighlight ? 'Starred Highlight' : 'Unstarred');
                        } catch (error) {
                          setOperationError(`Gallery item could not be updated: ${error.message}`);
                        }
                      }}
                      style={{
                        padding: '8px 14px', borderRadius: 10, border: 'none',
                        background: lightboxItem.isHighlight ? '#FEF3C7' : '#F1F5F9',
                        color: lightboxItem.isHighlight ? '#D97706' : '#334155',
                        fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6,
                      }}
                    >
                      <Star size={14} fill={lightboxItem.isHighlight ? '#F59E0B' : 'transparent'} />
                      {lightboxItem.isHighlight ? 'Starred' : 'Star'}
                    </button>
                  </div>
                </div>

                <p style={{ fontSize: '0.86rem', color: '#334155', lineHeight: 1.55, margin: '0 0 16px 0' }}>
                  {lightboxItem.caption}
                </p>

                <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid #E2E8F0', paddingTop: 14, fontSize: '0.78rem', color: '#64748B' }}>
                  <div>
                    Captured by <strong>{lightboxItem.author}</strong> ({lightboxItem.authorRole || 'Photographer'}) • Tag: <strong style={{ color: '#4F46E5' }}>{lightboxItem.tag}</strong>
                  </div>

                  <div style={{ display: 'flex', gap: 10 }}>
                    <a
                      href={lightboxItem.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: 'flex', alignItems: 'center', gap: 4, color: '#4F46E5',
                        textDecoration: 'none', fontWeight: 700,
                      }}
                    >
                      <Download size={14} /> Open Full Res
                    </a>

                    <button
                      type="button"
                      onClick={() => {
                        setItemToDelete(lightboxItem);
                      }}
                      style={{
                        border: 'none', background: 'none', color: '#EF4444',
                        fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 4,
                      }}
                    >
                      <Trash2 size={14} /> Delete
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── UPLOAD NEW HIGHLIGHT MODAL ── */}
        {showUploadModal && (
          <div className="eb-modal-backdrop" onClick={() => setShowUploadModal(false)}>
            <div className="eb-modal-box" style={{ maxWidth: 540 }} onClick={e => e.stopPropagation()}>
              <div className="eb-modal-header">
                <div className="eb-modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Camera size={20} color="#4F46E5" />
                  Upload Event Media Highlight
                </div>
                <button className="eb-modal-close-btn" onClick={() => setShowUploadModal(false)}>✕</button>
              </div>

              <form onSubmit={handleSaveNewMedia}>
                <div className="eb-modal-body" style={{ gap: 14 }}>
                  {/* Event picker */}
                  <div className="eb-form-group">
                    <label className="eb-form-label">Associated Event *</label>
                    <select
                      className="eb-form-input"
                      value={uploadForm.eventName || availableEvents[0] || ''}
                      onChange={e => setUploadForm({ ...uploadForm, eventName: e.target.value })}
                    >
                      {availableEvents.map(evt => (
                        <option key={evt} value={evt}>{evt}</option>
                      ))}
                    </select>
                  </div>

                  {/* Title & Category */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div className="eb-form-group">
                      <label className="eb-form-label">Highlight Title *</label>
                      <input
                        type="text"
                        className="eb-form-input"
                        placeholder="e.g. Mainstage Laser Climax"
                        required
                        value={uploadForm.title}
                        onChange={e => setUploadForm({ ...uploadForm, title: e.target.value })}
                      />
                    </div>
                    <div className="eb-form-group">
                      <label className="eb-form-label">Category *</label>
                      <select
                        className="eb-form-input"
                        value={uploadForm.category}
                        onChange={e => setUploadForm({ ...uploadForm, category: e.target.value })}
                      >
                        {CATEGORIES.filter(c => c !== 'All').map(c => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {/* Upload Source Tab: URL vs Local File */}
                  <div className="eb-form-group">
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <label className="eb-form-label" style={{ margin: 0 }}>Image Source *</label>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          type="button"
                          onClick={() => setUploadTab('url')}
                          style={{
                            padding: '3px 10px', borderRadius: 6, fontSize: '0.72rem', fontWeight: 700,
                            border: '1px solid', borderColor: uploadTab === 'url' ? '#4F46E5' : '#CBD5E1',
                            background: uploadTab === 'url' ? '#EEF2FF' : '#FFF',
                            color: uploadTab === 'url' ? '#4F46E5' : '#64748B', cursor: 'pointer',
                          }}
                        >
                          <Link2 size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} /> Web URL
                        </button>
                        <button
                          type="button"
                          onClick={() => setUploadTab('file')}
                          style={{
                            padding: '3px 10px', borderRadius: 6, fontSize: '0.72rem', fontWeight: 700,
                            border: '1px solid', borderColor: uploadTab === 'file' ? '#4F46E5' : '#CBD5E1',
                            background: uploadTab === 'file' ? '#EEF2FF' : '#FFF',
                            color: uploadTab === 'file' ? '#4F46E5' : '#64748B', cursor: 'pointer',
                          }}
                        >
                          <Upload size={11} style={{ verticalAlign: 'middle', marginRight: 3 }} /> Local File
                        </button>
                      </div>
                    </div>

                    {uploadTab === 'url' ? (
                      <div>
                        <input
                          type="url"
                          className="eb-form-input"
                          placeholder="https://images.unsplash.com/... (High-res image URL)"
                          value={uploadForm.url}
                          onChange={e => setUploadForm({ ...uploadForm, url: e.target.value })}
                        />
                      </div>
                    ) : (
                      <div>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={handleFileChange}
                          style={{
                            width: '100%', padding: '8px', border: '2px dashed #CBD5E1',
                            borderRadius: 10, background: '#F8FAFC', fontSize: '0.8rem',
                          }}
                        />
                        {isCompressing && (
                          <div style={{ fontSize: '0.72rem', color: '#4F46E5', marginTop: 4, fontWeight: 600 }}>
                            ⚡ Optimizing and compressing image for fast storage...
                          </div>
                        )}
                        {filePreview && (
                          <div style={{ marginTop: 8, height: 110, borderRadius: 8, overflow: 'hidden', border: '1px solid #CBD5E1' }}>
                            <img src={filePreview} alt="Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Photographer / Author */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    <div className="eb-form-group">
                      <label className="eb-form-label">Photographer / Creator</label>
                      <input
                        type="text"
                        className="eb-form-input"
                        placeholder="e.g. Elena Rostova (@elena_rave)"
                        value={uploadForm.author}
                        onChange={e => setUploadForm({ ...uploadForm, author: e.target.value })}
                      />
                    </div>
                    <div className="eb-form-group">
                      <label className="eb-form-label">Hashtag / Tag</label>
                      <input
                        type="text"
                        className="eb-form-input"
                        placeholder="#NeonHorizons2026"
                        value={uploadForm.tag}
                        onChange={e => setUploadForm({ ...uploadForm, tag: e.target.value })}
                      />
                    </div>
                  </div>

                  {/* Caption */}
                  <div className="eb-form-group">
                    <label className="eb-form-label">Caption / Debrief Description</label>
                    <textarea
                      className="eb-form-textarea"
                      placeholder="Describe the operational achievement, stage visual, or crowd flow demonstrated..."
                      rows={3}
                      value={uploadForm.caption}
                      onChange={e => setUploadForm({ ...uploadForm, caption: e.target.value })}
                    />
                  </div>

                  {/* Checkboxes: Highlight & Report inclusion */}
                  <div style={{ background: '#F8FAFC', border: '1px solid #E2E8F0', padding: '12px 14px', borderRadius: 10, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', fontWeight: 700, color: '#1E293B', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={uploadForm.includeInReport}
                        onChange={e => setUploadForm({ ...uploadForm, includeInReport: e.target.checked })}
                        style={{ accentColor: '#10B981', width: 16, height: 16 }}
                      />
                      Include in Client Debrief Report (Auto-embeds into Report Builder)
                    </label>

                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', fontWeight: 700, color: '#1E293B', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={uploadForm.isHighlight}
                        onChange={e => setUploadForm({ ...uploadForm, isHighlight: e.target.checked })}
                        style={{ accentColor: '#F59E0B', width: 16, height: 16 }}
                      />
                      Feature as Key Highlight (Starred)
                    </label>
                  </div>
                </div>

                {uploadError && (
                  <div role="alert" className="alert alert-danger" style={{ margin: '0 24px 12px' }}>
                    {uploadError}
                  </div>
                )}

                <div className="eb-modal-footer">
                  <button type="button" className="eb-btn-cancel" onClick={() => { setUploadError(''); setShowUploadModal(false); }}>
                    Cancel
                  </button>
                  <button type="submit" className="eb-btn-submit" disabled={isCompressing || isSaving}>
                    {isSaving ? 'Saving...' : 'Save Highlight'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ── DELETE CONFIRMATION MODAL ── */}
        {itemToDelete && (
          <div className="eb-modal-backdrop" onClick={() => setItemToDelete(null)}>
            <div className="eb-modal-box" style={{ maxWidth: 420 }} onClick={e => e.stopPropagation()}>
              <div className="eb-modal-header">
                <div className="eb-modal-title" style={{ color: '#EF4444', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Trash2 size={18} /> Delete Media Highlight?
                </div>
                <button className="eb-modal-close-btn" onClick={() => setItemToDelete(null)}>✕</button>
              </div>

              <div className="eb-modal-body" style={{ gap: 12 }}>
                <p style={{ margin: 0, fontSize: '0.88rem', color: '#0F172A', lineHeight: 1.5, fontWeight: 500 }}>
                  Are you sure you want to delete <strong>"{itemToDelete.title}"</strong> from the event gallery?
                </p>
                <div style={{ height: 100, borderRadius: 10, overflow: 'hidden', border: '1px solid #E2E8F0' }}>
                  <img src={itemToDelete.url} alt={itemToDelete.title} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                </div>
                <span style={{ fontSize: '0.76rem', color: '#64748B' }}>
                  This will also remove the photo from any upcoming Client Report debriefs.
                </span>
              </div>

              <div className="eb-modal-footer">
                <button type="button" className="eb-btn-cancel" onClick={() => setItemToDelete(null)}>
                  Cancel
                </button>
                <button
                  type="button"
                  className="eb-btn-submit"
                  style={{ background: '#EF4444' }}
                  onClick={() => confirmDeleteItem(itemToDelete.id)}
                >
                  Yes, Delete Photo
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── TOAST NOTIFICATION ── */}
        {toastMessage && (
          <div style={{
            position: 'fixed', bottom: 24, right: 24,
            background: '#0F172A', color: '#FFFFFF',
            padding: '12px 20px', borderRadius: 14,
            fontSize: '0.84rem', fontWeight: 700,
            boxShadow: '0 10px 30px rgba(0,0,0,0.3)',
            display: 'flex', alignItems: 'center', gap: 10,
            zIndex: 9999, animation: 'fadeIn 0.2s ease-out',
          }}>
            <Sparkles size={16} color="#F59E0B" />
            {toastMessage}
          </div>
        )}
      </div>
    </div>
  );
}
