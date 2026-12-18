import { useMemo, useState, useEffect, useRef, useCallback } from 'react';
import {
  History,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Terminal,
  Sparkles,
  Trash2,
  MessageSquare,
  AlertTriangle,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
} from 'lucide-react';
import BranchedMenu from './BranchedMenu';

const MAX_CUSTOM_TITLE_LENGTH = 80;
const MENU_WIDTH = 160;
const MENU_ESTIMATED_HEIGHT = 128;

const formatDomain = (rawUrl) => {
  if (!rawUrl || typeof rawUrl !== 'string') return '';
  const trimmed = rawUrl.trim();
  if (!trimmed) return '';
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProtocol);
    return parsed.hostname.replace(/^www\./i, '').replace(/\/+$/, '');
  } catch {
    return trimmed
      .replace(/^https?:\/\//i, '')
      .replace(/[/?#].*$/, '')
      .replace(/^www\./i, '')
      .replace(/\/+$/, '');
  }
};

const getHistoryDisplay = (msg) => {
  const rawUrl = msg?.url || msg?.prompt || '';
  const domain = formatDomain(rawUrl);
  const rawTitle =
    (typeof msg?.customTitle === 'string' && msg.customTitle.trim()) ||
    (typeof msg?.title === 'string' && msg.title.trim()) ||
    (typeof msg?.scrapeData?.title === 'string' && msg.scrapeData.title.trim()) ||
    '';
  const cleanTitle = rawTitle.replace(/\s+/g, ' ').trim();
  const label = cleanTitle || domain || 'Untitled query';
  const subtitle = domain && domain.toLowerCase() !== label.toLowerCase() ? domain : '';
  const tooltip = cleanTitle && rawUrl ? `${cleanTitle} — ${rawUrl}` : rawUrl || label;

  return { label, subtitle, tooltip, domain };
};

const sortByUpdatedDesc = (items) =>
  items
    .map((msg, index) => ({
      msg,
      index,
      ts: msg?.updatedAt ? Date.parse(msg.updatedAt) || 0 : 0,
    }))
    .sort((a, b) => (b.ts !== a.ts ? b.ts - a.ts : a.index - b.index))
    .map((entry) => entry.msg);

export default function HistorySidebar({
  isOpen,
  onToggle,
  messages,
  activeMessageId,
  onSelectMessage,
  onRenameMessage,
  onTogglePinMessage,
  onDeleteMessage,
  onNewPrompt,
  onClearHistory,
  sharedHistoryDisabled = false,
}) {
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState(null); // { id, top, left }
  const [renameTarget, setRenameTarget] = useState(null); // message object
  const [renameValue, setRenameValue] = useState('');
  const [renameError, setRenameError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null); // message object

  const menuRef = useRef(null);
  const triggerRefs = useRef(new Map());
  const renameInputRef = useRef(null);
  const scrollContainerRef = useRef(null);

  const closeMenu = useCallback((restoreFocus = false) => {
    setOpenMenu((prev) => {
      if (restoreFocus && prev?.id) {
        requestAnimationFrame(() => triggerRefs.current.get(prev.id)?.focus());
      }
      return null;
    });
  }, []);

  // Close menus/modals cleanly on Escape
  useEffect(() => {
    if (!confirmClearOpen && !renameTarget && !deleteTarget) return;
    const handleKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (renameTarget) {
        setRenameTarget(null);
        setRenameError('');
      } else if (deleteTarget) {
        setDeleteTarget(null);
      } else if (confirmClearOpen) {
        setConfirmClearOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [confirmClearOpen, renameTarget, deleteTarget]);

  // Focus rename input when rename dialog opens
  useEffect(() => {
    if (!renameTarget) return;
    const frame = requestAnimationFrame(() => {
      renameInputRef.current?.focus();
      renameInputRef.current?.select();
    });
    return () => cancelAnimationFrame(frame);
  }, [renameTarget]);

  // Manage contextual dropdown menu outside-click, Escape, scroll, and focus
  useEffect(() => {
    if (!openMenu) return;

    const focusFrame = requestAnimationFrame(() => {
      const firstItem = menuRef.current?.querySelector('[role="menuitem"]');
      firstItem?.focus();
    });

    const handlePointerDown = (e) => {
      const target = e.target;
      if (menuRef.current?.contains(target)) return;
      const triggerEl = triggerRefs.current.get(openMenu.id);
      if (triggerEl?.contains(target)) return;
      closeMenu(false);
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeMenu(true);
        return;
      }
      if (!menuRef.current) return;
      const items = Array.from(menuRef.current.querySelectorAll('[role="menuitem"]'));
      if (items.length === 0) return;
      const currentIdx = items.indexOf(document.activeElement);

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        items[(currentIdx + 1) % items.length]?.focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        items[(currentIdx - 1 + items.length) % items.length]?.focus();
      } else if (e.key === 'Home') {
        e.preventDefault();
        items[0]?.focus();
      } else if (e.key === 'End') {
        e.preventDefault();
        items[items.length - 1]?.focus();
      }
    };

    const handleCloseOnViewportChange = () => closeMenu(false);
    const scroller = scrollContainerRef.current;

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleCloseOnViewportChange);
    scroller?.addEventListener('scroll', handleCloseOnViewportChange, { passive: true });

    return () => {
      cancelAnimationFrame(focusFrame);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleCloseOnViewportChange);
      scroller?.removeEventListener('scroll', handleCloseOnViewportChange);
    };
  }, [openMenu, closeMenu]);

  // Close open menu if sidebar collapses or target message disappears
  useEffect(() => {
    if (!isOpen && openMenu) closeMenu(false);
  }, [isOpen, openMenu, closeMenu]);

  useEffect(() => {
    if (openMenu && !messages.some((m) => m.id === openMenu.id)) {
      closeMenu(false);
    }
  }, [messages, openMenu, closeMenu]);

  const handleToggleMenu = useCallback(
    (e, msg) => {
      e.stopPropagation();
      e.preventDefault();
      if (openMenu?.id === msg.id) {
        closeMenu(false);
        return;
      }
      const rect = e.currentTarget.getBoundingClientRect();
      const left = Math.min(
        Math.max(8, rect.right - MENU_WIDTH),
        Math.max(8, window.innerWidth - MENU_WIDTH - 8)
      );
      const openUpward = rect.bottom + MENU_ESTIMATED_HEIGHT + 12 > window.innerHeight;
      const top = openUpward ? Math.max(8, rect.top - MENU_ESTIMATED_HEIGHT - 4) : rect.bottom + 4;
      setOpenMenu({ id: msg.id, top, left });
    },
    [openMenu, closeMenu]
  );

  const openRenameModal = (msg) => {
    const { label } = getHistoryDisplay(msg);
    closeMenu(false);
    setRenameTarget(msg);
    setRenameValue(label.slice(0, MAX_CUSTOM_TITLE_LENGTH));
    setRenameError('');
  };

  const handleRenameSubmit = (e) => {
    e.preventDefault();
    if (!renameTarget) return;
    const cleaned = renameValue.trim();
    if (!cleaned) {
      setRenameError('Title cannot be empty.');
      return;
    }
    const saved = onRenameMessage?.(renameTarget.id, cleaned.slice(0, MAX_CUSTOM_TITLE_LENGTH));
    if (saved === false) {
      setRenameError('Title cannot be empty.');
      return;
    }
    setRenameTarget(null);
    setRenameError('');
  };

  const handlePinAction = (msg) => {
    closeMenu(false);
    onTogglePinMessage?.(msg.id);
  };

  const openDeleteModal = (msg) => {
    closeMenu(false);
    setDeleteTarget(msg);
  };

  const handleConfirmDelete = () => {
    if (!deleteTarget) return;
    onDeleteMessage?.(deleteTarget.id);
    setDeleteTarget(null);
  };

  const { pinnedMessages, recentMessages } = useMemo(() => {
    const pinned = [];
    const recent = [];
    for (const msg of messages) {
      if (msg.isPinned) pinned.push(msg);
      else recent.push(msg);
    }
    return {
      pinnedMessages: sortByUpdatedDesc(pinned),
      recentMessages: sortByUpdatedDesc(recent),
    };
  }, [messages]);

  const menuMessage = useMemo(
    () => (openMenu ? messages.find((m) => m.id === openMenu.id) || null : null),
    [messages, openMenu]
  );

  const buildHistoryNode = useCallback(
    (msg) => {
      const { label, subtitle, tooltip } = getHistoryDisplay(msg);
      const isMenuOpen = openMenu?.id === msg.id;
      return {
        value: msg.id,
        label,
        subtitle,
        title: tooltip,
        menuOpen: isMenuOpen,
        icon: msg.isPinned ? (
          <Pin className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
        ) : (
          <MessageSquare className="w-3.5 h-3.5 text-sky-400/90" aria-hidden="true" />
        ),
        trailing: (
          <button
            ref={(el) => {
              if (el) triggerRefs.current.set(msg.id, el);
              else triggerRefs.current.delete(msg.id);
            }}
            type="button"
            aria-label={`Actions for ${label}`}
            aria-haspopup="menu"
            aria-expanded={isMenuOpen}
            onClick={(e) => handleToggleMenu(e, msg)}
            className={`p-1 rounded-md text-zinc-500 hover:text-zinc-100 hover:bg-zinc-800/80 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-sky-500/70 ${
              isMenuOpen ? 'bg-zinc-800/80 text-zinc-100' : ''
            }`}
          >
            <MoreHorizontal className="w-3.5 h-3.5" />
          </button>
        ),
        meta: msg,
      };
    },
    [openMenu, handleToggleMenu]
  );

  // Build BranchedMenu sections from pinned, recent, and workspace items
  const menuItems = useMemo(() => {
    const sections = [];

    if (pinnedMessages.length > 0) {
      sections.push({
        label: `Pinned (${pinnedMessages.length})`,
        children: pinnedMessages.map(buildHistoryNode),
      });
    }

    const recentChildren =
      recentMessages.length > 0
        ? recentMessages.map(buildHistoryNode)
        : [
            {
              value: 'empty-history',
              label: pinnedMessages.length > 0 ? 'No unpinned queries' : 'No queries yet',
              icon: <Terminal className="w-3.5 h-3.5 text-zinc-500" />,
            },
          ];

    sections.push({
      label: `Recent (${recentMessages.length})`,
      children: recentChildren,
    });

    sections.push({
      label: 'Workspace',
      children: [
        {
          value: 'nav-terminal',
          label: 'URL Terminal',
          icon: <Sparkles className="w-3.5 h-3.5 text-purple-400/90" />,
        },
        {
          value: 'nav-feed',
          label: 'Session Output',
          icon: <Terminal className="w-3.5 h-3.5 text-zinc-400" />,
        },
      ],
    });

    return sections;
  }, [pinnedMessages, recentMessages, buildHistoryNode]);

  const handleSelect = (value) => {
    if (value === 'empty-history') return;

    if (value === 'nav-terminal') {
      onNewPrompt?.();
      return;
    }
    if (value === 'nav-feed') {
      document.getElementById('session-feed')?.scrollIntoView({ behavior: 'smooth' });
      return;
    }

    onSelectMessage?.(value);
  };

  // Remount BranchedMenu when the section layout or newest query ID changes so sections stay open
  const latestMsgId = messages[0]?.id ?? 'empty';
  const hasPinned = pinnedMessages.length > 0 ? 'pinned' : 'unpinned';
  const defaultOpenSections = menuItems.map((_, idx) => idx);
  const deleteDisplay = deleteTarget ? getHistoryDisplay(deleteTarget) : null;

  return (
    <>
      {/* Floating Open Pill (visible when sidebar is collapsed) */}
      {!isOpen && (
        <div className="fixed top-5 left-5 z-40 group rounded-full">
          {/* Outer blurred edge glow (only visible on hover) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-[2px] rounded-full overflow-hidden blur-md opacity-0 group-hover:opacity-100 transition-opacity duration-300"
          >
            <div className="edge-glow-sweep edge-glow-sweep-loop" />
          </div>

          {/* Crisp 1.5px illuminated edge border ring (only visible on hover) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -inset-[1.5px] rounded-full overflow-hidden opacity-0 group-hover:opacity-100 transition-opacity duration-300"
          >
            <div className="edge-glow-sweep edge-glow-sweep-loop" />
          </div>

          <button
            type="button"
            onClick={onToggle}
            className="relative flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#121217]/95 hover:bg-zinc-900/95 backdrop-blur-xl border border-zinc-800/80 text-xs font-mono text-zinc-200 hover:text-white shadow-lg group-hover:shadow-[0_0_24px_rgba(56,189,248,0.22)] transition-all"
            title="Open History Sidebar"
          >
            <PanelLeftOpen className="w-4 h-4 text-sky-400" />
            <span className="hidden sm:inline">History</span>
            {messages.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-zinc-800 text-[10px] text-zinc-300">
                {messages.length}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Mobile Backdrop */}
      {isOpen && (
        <div
          onClick={onToggle}
          className="fixed inset-0 z-30 bg-black/50 backdrop-blur-xs lg:hidden"
          aria-hidden="true"
        />
      )}

      {/* Side Menu Bar */}
      <aside
        aria-label="Prompt history sidebar"
        className={`fixed top-0 left-0 bottom-0 z-40 w-72 bg-[#0c0c10]/92 backdrop-blur-xl border-r border-zinc-800/80 flex flex-col transition-transform duration-300 ease-out ${
          isOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Sidebar Header */}
        <div className="flex items-center justify-between px-4 py-4 border-b border-zinc-800/70">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-zinc-900 border border-zinc-800 flex items-center justify-center text-sky-400">
              <History className="w-3.5 h-3.5" />
            </div>
            <div>
              <h2 className="text-xs font-mono font-semibold tracking-wider text-zinc-100 uppercase">
                History
              </h2>
              <p className="text-[10px] font-mono text-zinc-500">
                {messages.length} {messages.length === 1 ? 'query' : 'queries'} saved
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggle}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/70 transition-colors"
            title="Collapse History Sidebar"
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        </div>

        {/* New Prompt CTA */}
        <div className="px-4 pt-3 pb-2 space-y-2">
          <button
            type="button"
            onClick={onNewPrompt}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-zinc-900/90 hover:bg-zinc-800 border border-zinc-800 hover:border-zinc-700 text-xs font-mono text-zinc-200 transition-colors"
          >
            <Plus className="w-3.5 h-3.5 text-sky-400" />
            <span>New Prompt</span>
          </button>

          {sharedHistoryDisabled && (
            <div
              role="status"
              className="rounded-lg bg-zinc-900/70 border border-zinc-800/80 px-2.5 py-2 text-[10px] font-mono text-zinc-400 leading-relaxed"
            >
              Shared server history is disabled in public demo mode. Queries stay private to this browser.
            </div>
          )}
        </div>

        {/* React Bits BranchedMenu */}
        <div ref={scrollContainerRef} className="flex-1 overflow-y-auto px-4 py-3">
          <BranchedMenu
            key={`${latestMsgId}-${messages.length}-${hasPinned}`}
            items={menuItems}
            defaultOpen={defaultOpenSections}
            defaultActive={activeMessageId || messages[0]?.id || 'nav-terminal'}
            onSelect={handleSelect}
            color="#e4e4e7"
            accentColor="#38bdf8"
            lineColor="#27272a"
            width={244}
            rowHeight={34}
            indent={36}
            fontSize={13}
            className="w-full font-mono"
          />
        </div>

        {/* Sidebar Footer */}
        <div className="px-4 py-3 border-t border-zinc-800/70 flex items-center justify-between">
          <span className="text-[10px] font-mono text-zinc-600">
            {sharedHistoryDisabled ? 'PUBLIC DEMO • BROWSER ONLY' : 'LOCAL SESSION'}
          </span>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-mono text-zinc-500 hover:text-red-400 hover:bg-red-950/30 transition-colors"
              title="Clear history"
            >
              <Trash2 className="w-3 h-3" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </aside>

      {/* Fixed-position contextual menu (avoids clipping inside tree overflow) */}
      {openMenu && menuMessage && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Conversation actions"
          style={{ top: openMenu.top, left: openMenu.left, width: MENU_WIDTH }}
          className="fixed z-50 rounded-xl bg-[#121217]/98 backdrop-blur-xl border border-zinc-800 shadow-2xl p-1 font-mono text-xs"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => openRenameModal(menuMessage)}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-200 hover:bg-zinc-800/90 focus:bg-zinc-800/90 focus:outline-none transition-colors text-left"
          >
            <Pencil className="w-3.5 h-3.5 text-zinc-400" />
            <span>Rename</span>
          </button>
          <button
            type="button"
            role="menuitem"
            onClick={() => handlePinAction(menuMessage)}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-zinc-200 hover:bg-zinc-800/90 focus:bg-zinc-800/90 focus:outline-none transition-colors text-left"
          >
            {menuMessage.isPinned ? (
              <>
                <PinOff className="w-3.5 h-3.5 text-sky-400" />
                <span>Unpin</span>
              </>
            ) : (
              <>
                <Pin className="w-3.5 h-3.5 text-sky-400" />
                <span>Pin</span>
              </>
            )}
          </button>
          <div className="my-1 border-t border-zinc-800/80" role="separator" />
          <button
            type="button"
            role="menuitem"
            onClick={() => openDeleteModal(menuMessage)}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-red-400 hover:bg-red-950/50 focus:bg-red-950/50 focus:outline-none transition-colors text-left"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Delete</span>
          </button>
        </div>
      )}

      {/* Rename Conversation Dialog */}
      {renameTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm px-4"
          onClick={() => {
            setRenameTarget(null);
            setRenameError('');
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rename-conversation-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-[#121217] border border-zinc-800 shadow-2xl p-5 corner-brackets"
          >
            <form onSubmit={handleRenameSubmit} noValidate>
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
                  <Pencil className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <h3
                    id="rename-conversation-title"
                    className="text-sm font-mono font-semibold text-zinc-100"
                  >
                    Rename conversation
                  </h3>
                  <p className="mt-0.5 text-[11px] font-mono text-zinc-500 truncate">
                    {formatDomain(renameTarget.url || renameTarget.prompt) || 'Saved query'}
                  </p>
                </div>
              </div>

              <div className="mt-4">
                <label htmlFor="rename-conversation-input" className="sr-only">
                  Conversation title
                </label>
                <input
                  ref={renameInputRef}
                  id="rename-conversation-input"
                  type="text"
                  maxLength={MAX_CUSTOM_TITLE_LENGTH}
                  value={renameValue}
                  onChange={(e) => {
                    setRenameValue(e.target.value);
                    if (renameError) setRenameError('');
                  }}
                  placeholder="Enter a custom title"
                  className="w-full rounded-xl bg-zinc-950/80 border border-zinc-800 focus:border-sky-500/60 focus:outline-none px-3 py-2 text-xs font-mono text-zinc-100 placeholder-zinc-600"
                />
                <div className="mt-1.5 flex items-center justify-between text-[10px] font-mono">
                  <span className="text-red-400">{renameError}</span>
                  <span className="text-zinc-500">
                    {renameValue.length}/{MAX_CUSTOM_TITLE_LENGTH}
                  </span>
                </div>
              </div>

              <div className="mt-4 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setRenameTarget(null);
                    setRenameError('');
                  }}
                  className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 text-xs font-mono transition-colors"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-sky-500/90 hover:bg-sky-500 text-zinc-950 text-xs font-mono font-semibold transition-colors"
                >
                  Save
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Individual Conversation Confirmation Popup */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm px-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-conversation-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-[#121217] border border-zinc-800 shadow-2xl p-5 corner-brackets"
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400 shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3
                  id="delete-conversation-title"
                  className="text-sm font-mono font-semibold text-zinc-100"
                >
                  Delete conversation?
                </h3>
                <p className="mt-1 text-xs font-sans text-zinc-400 leading-relaxed">
                  This will permanently delete this conversation and its saved history. This action cannot be undone.
                </p>
                {deleteDisplay && (
                  <p className="mt-2 rounded-lg bg-zinc-900/80 border border-zinc-800 px-2.5 py-1.5 text-[11px] font-mono text-zinc-200 truncate">
                    {deleteDisplay.label}
                    {deleteDisplay.subtitle ? (
                      <span className="text-zinc-500"> · {deleteDisplay.subtitle}</span>
                    ) : null}
                  </p>
                )}
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 text-xs font-mono transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-3 py-1.5 rounded-lg bg-red-500/90 hover:bg-red-500 text-white text-xs font-mono font-medium transition-colors"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Clear History Confirmation Popup */}
      {confirmClearOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm px-4"
          onClick={() => setConfirmClearOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="clear-history-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl bg-[#121217] border border-zinc-800 shadow-2xl p-5 corner-brackets"
          >
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-400 shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div>
                <h3
                  id="clear-history-title"
                  className="text-sm font-mono font-semibold text-zinc-100"
                >
                  Clear history?
                </h3>
                <p className="mt-1 text-xs font-sans text-zinc-400 leading-relaxed">
                  This will permanently remove all {messages.length}{' '}
                  {messages.length === 1 ? 'query' : 'queries'} from your local session.
                </p>
              </div>
            </div>

            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-zinc-300 border border-zinc-800 text-xs font-mono transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onClearHistory?.();
                  setConfirmClearOpen(false);
                }}
                className="px-3 py-1.5 rounded-lg bg-red-500/90 hover:bg-red-500 text-white text-xs font-mono font-medium transition-colors"
              >
                Clear History
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
