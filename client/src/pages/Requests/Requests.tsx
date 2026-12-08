import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FiTv,
  FiFilm,
  FiGlobe,
  FiSend,
  FiMessageSquare,
  FiCheckCircle,
  FiAlertCircle,
  FiArrowLeft,
  FiInbox,
} from 'react-icons/fi';
import { requestsAPI } from '../../services/api';
import TopBar from '../../components/TopBar/TopBar';
import './Requests.css';

type RequestCategory = 'movie' | 'series' | 'anime' | 'issue' | 'other';
type RequestStatus = 'open' | 'reviewed' | 'resolved';

interface UserRequestItem {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  category: RequestCategory;
  subject: string;
  languageOrPlatform: string;
  details: string;
  status: RequestStatus;
  ownerReply: string;
  createdAt: string;
  updatedAt: string;
}

const CATEGORIES: Array<{ id: RequestCategory; label: string; icon: string; placeholder: string }> = [
  { id: 'movie', label: 'Movie Update / Request', icon: '🎬', placeholder: 'e.g. Add Coolie or missing Kollywood / Hindi movie' },
  { id: 'series', label: 'TV Series Request', icon: '📺', placeholder: 'e.g. Missing season or show on Netflix / SonyLIV' },
  { id: 'anime', label: 'Anime Update', icon: '🗾', placeholder: 'e.g. Missing anime episode or Crunchyroll title' },
  { id: 'issue', label: 'Report Issue / Bug', icon: '🛠️', placeholder: 'e.g. Poster not loading or filter problem on page' },
  { id: 'other', label: 'General Query', icon: '💬', placeholder: 'e.g. Suggestion or feature question for Watch Compass' },
];

const CATEGORY_LABELS: Record<RequestCategory, string> = {
  movie: 'Movie',
  series: 'TV Series',
  anime: 'Anime',
  issue: 'Issue / Bug',
  other: 'Query',
};

export default function Requests() {
  const navigate = useNavigate();

  const [category, setCategory] = useState<RequestCategory>('movie');
  const [subject, setSubject] = useState('');
  const [languageOrPlatform, setLanguageOrPlatform] = useState('');
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [requests, setRequests] = useState<UserRequestItem[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [isOwner, setIsOwner] = useState(false);
  const [viewScope, setViewScope] = useState<'all' | 'mine'>('mine');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    requestsAPI
      .getAll(viewScope)
      .then((res) => {
        if (cancelled) return;
        const ownerFlag = Boolean(res.data?.isOwner);
        setIsOwner(ownerFlag);
        setRequests(res.data?.requests || []);
      })
      .catch((err) => {
        console.error('Failed to load requests:', err);
      })
      .finally(() => {
        if (!cancelled) setLoadingList(false);
      });

    return () => {
      cancelled = true;
    };
  }, [viewScope]);

  const reloadRequests = async (scopeToLoad: 'all' | 'mine') => {
    try {
      const res = await requestsAPI.getAll(scopeToLoad);
      setIsOwner(Boolean(res.data?.isOwner));
      setRequests(res.data?.requests || []);
    } catch (err) {
      console.error('Reload requests failed:', err);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    const trimmedSubject = subject.trim();
    const trimmedDetails = details.trim();
    if (trimmedSubject.length < 2) {
      setFeedback({ type: 'error', text: 'Please enter a title or short subject.' });
      return;
    }
    if (trimmedDetails.length < 5) {
      setFeedback({ type: 'error', text: 'Please add details about the update or issue (at least 5 characters).' });
      return;
    }

    setSubmitting(true);
    try {
      await requestsAPI.submit({
        category,
        subject: trimmedSubject,
        languageOrPlatform: languageOrPlatform.trim(),
        details: trimmedDetails,
      });
      setSubject('');
      setLanguageOrPlatform('');
      setDetails('');
      setFeedback({
        type: 'success',
        text: 'Your message has been sent! We will review your request or issue update soon.',
      });
      await reloadRequests(viewScope);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.response?.data?.message || 'Could not send message right now. Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleOwnerUpdate = async (id: string, nextStatus: RequestStatus) => {
    setUpdatingId(id);
    try {
      const reply = (replyDrafts[id] || '').trim();
      await requestsAPI.updateStatus(id, {
        status: nextStatus,
        ...(reply ? { ownerReply: reply } : {}),
      });
      await reloadRequests(viewScope);
    } catch (err) {
      console.error('Failed to update status:', err);
    } finally {
      setUpdatingId(null);
    }
  };

  const activeCategoryObj = CATEGORIES.find((c) => c.id === category) || CATEGORIES[0];

  return (
    <div className="requests-page-wrapper" id="requests-page">
      {/* Top Sub-Navigation Toolbar matching Finder & Global Finder */}
      <div className="simkl-subnav-bar">
        <div className="subnav-left">
          <div className="subnav-category-pills">
            <button className="cat-pill" onClick={() => navigate('/finder?type=series')}>
              <FiTv size={13} style={{ marginRight: 6 }} /> TV SHOWS
            </button>
            <button className="cat-pill" onClick={() => navigate('/finder?type=movie')}>
              <FiFilm size={13} style={{ marginRight: 6 }} /> MOVIES
            </button>
            <button className="cat-pill" onClick={() => navigate('/finder?type=anime')}>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: 6, display: 'inline-block', verticalAlign: 'middle' }}>
                <path d="M4 6h16M2 3h20M6 6v15M18 6v15M9 10h6" />
              </svg>
              ANIME
            </button>
          </div>

          <div className="subnav-links">
            <button className="subnav-link subnav-search-btn" onClick={() => navigate('/search')}>
              <FiGlobe size={14} /> GLOBAL FINDER
            </button>
            <button className="subnav-link" onClick={() => navigate('/library')}>
              MY LIST
            </button>
            <button className="subnav-link" onClick={() => navigate('/trending')}>
              TRENDING
            </button>
            <button className="subnav-link" onClick={() => navigate('/premieres')}>
              PREMIERES
            </button>
            <button className="subnav-link active" onClick={() => navigate('/requests')}>
              REQUESTS
            </button>
          </div>
        </div>
        <TopBar />
      </div>

      <div className="requests-main-container">
        <div className="requests-header-row">
          <div>
            <button type="button" className="requests-back-link" onClick={() => navigate('/finder')}>
              <FiArrowLeft /> Back to Finder
            </button>
            <h1 className="requests-page-title">
              <FiMessageSquare /> Requests, Updates & Queries
            </h1>
            <p className="requests-page-subtitle">
              Want a movie, TV series, or anime added/updated, or facing any issue on the site? Send us a direct message below.
            </p>
          </div>
        </div>

        <div className="requests-grid-layout">
          {/* Left: Submit Form */}
          <section className="requests-card">
            <h2 className="requests-card-heading">Send a Request or Report an Issue</h2>

            <div className="req-category-pills" role="group" aria-label="Request category">
              {CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  className={`req-cat-pill ${category === cat.id ? 'active' : ''}`}
                  onClick={() => setCategory(cat.id)}
                >
                  <span>{cat.icon}</span>
                  <span>{cat.label}</span>
                </button>
              ))}
            </div>

            <form className="req-form" onSubmit={handleSubmit}>
              <div className="req-field">
                <label htmlFor="req-subject">Title / Subject *</label>
                <input
                  id="req-subject"
                  type="text"
                  maxLength={160}
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder={activeCategoryObj.placeholder}
                  required
                />
              </div>

              <div className="req-field">
                <label htmlFor="req-context">Language, Cinema or Streaming Platform (Optional)</label>
                <input
                  id="req-context"
                  type="text"
                  maxLength={120}
                  value={languageOrPlatform}
                  onChange={(e) => setLanguageOrPlatform(e.target.value)}
                  placeholder="e.g. Kollywood / Prime Video / ZEE5 / Global Finder"
                />
              </div>

              <div className="req-field">
                <label htmlFor="req-details">Message / Details *</label>
                <textarea
                  id="req-details"
                  rows={5}
                  maxLength={2000}
                  value={details}
                  onChange={(e) => setDetails(e.target.value)}
                  placeholder="Describe the movie, series, anime update, or exact issue you ran into..."
                  required
                />
              </div>

              {feedback && (
                <div className={`req-feedback ${feedback.type}`}>
                  {feedback.type === 'success' ? <FiCheckCircle /> : <FiAlertCircle />}
                  <span>{feedback.text}</span>
                </div>
              )}

              <button type="submit" className="req-submit-btn" disabled={submitting}>
                <FiSend />
                <span>{submitting ? 'Sending...' : 'Send Message'}</span>
              </button>
            </form>
          </section>

          {/* Right: Submitted Tickets + Owner Inbox */}
          <section className="requests-card">
            <div className="req-list-header">
              <h2 className="requests-card-heading">
                <FiInbox /> {isOwner && viewScope === 'all' ? 'All User Messages (Owner Inbox)' : 'Your Submitted Requests'}
              </h2>
              {isOwner && (
                <div className="req-scope-tabs">
                  <button
                    type="button"
                    className={`req-scope-btn ${viewScope === 'all' ? 'active' : ''}`}
                    onClick={() => {
                      setLoadingList(true);
                      setViewScope('all');
                    }}
                  >
                    Owner Inbox
                  </button>
                  <button
                    type="button"
                    className={`req-scope-btn ${viewScope === 'mine' ? 'active' : ''}`}
                    onClick={() => {
                      setLoadingList(true);
                      setViewScope('mine');
                    }}
                  >
                    My Messages
                  </button>
                </div>
              )}
            </div>

            {loadingList ? (
              <p className="req-empty-text">Loading messages...</p>
            ) : requests.length === 0 ? (
              <div className="req-empty-box">
                <p className="req-empty-text">No messages yet. Use the form on the left to request titles or report any issue.</p>
              </div>
            ) : (
              <div className="req-items-list">
                {requests.map((item) => (
                  <article key={item.id} className="req-item-card">
                    <div className="req-item-top">
                      <span className={`req-badge cat-${item.category}`}>
                        {CATEGORY_LABELS[item.category] || item.category}
                      </span>
                      <span className={`req-status status-${item.status}`}>
                        {item.status.toUpperCase()}
                      </span>
                    </div>

                    <h3 className="req-item-subject">{item.subject}</h3>

                    {item.languageOrPlatform && (
                      <p className="req-item-meta">Context: {item.languageOrPlatform}</p>
                    )}

                    <p className="req-item-details">{item.details}</p>

                    <div className="req-item-footer">
                      <span>
                        From: <strong>{item.userName}</strong> ({item.userEmail || 'member'})
                      </span>
                      <span>{new Date(item.createdAt).toLocaleDateString()}</span>
                    </div>

                    {item.ownerReply && (
                      <div className="req-owner-reply">
                        <strong>Reply:</strong> {item.ownerReply}
                      </div>
                    )}

                    {isOwner && viewScope === 'all' && (
                      <div className="req-owner-controls">
                        <input
                          type="text"
                          placeholder="Optional reply to user..."
                          value={replyDrafts[item.id] ?? item.ownerReply ?? ''}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({ ...prev, [item.id]: e.target.value }))
                          }
                          className="req-owner-reply-input"
                        />
                        <div className="req-owner-btns">
                          <button
                            type="button"
                            disabled={updatingId === item.id}
                            onClick={() => handleOwnerUpdate(item.id, 'reviewed')}
                            className="req-action-btn"
                          >
                            Mark Reviewed
                          </button>
                          <button
                            type="button"
                            disabled={updatingId === item.id}
                            onClick={() => handleOwnerUpdate(item.id, 'resolved')}
                            className="req-action-btn primary"
                          >
                            Mark Resolved
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
