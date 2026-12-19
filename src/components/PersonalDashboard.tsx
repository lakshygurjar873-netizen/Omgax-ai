import React, { useEffect, useState } from 'react';
import {
  Activity,
  Calendar,
  CheckCircle2,
  Clock,
  Compass,
  FileText,
  Globe2,
  Layers,
  MessageSquare,
  Plus,
  RefreshCcw,
  Search,
  Sparkles,
  Star,
  Tag,
  Trash2,
  User,
  Volume2,
} from 'lucide-react';
import { OmegaxPersistentState, ChatSession, MemoryItem } from '../engine/types';

interface PersonalDashboardProps {
  state: OmegaxPersistentState;
  activeSessionId: string;
  onRefreshState: () => Promise<void>;
  onCreateSession: () => Promise<void>;
  onSelectSession: (id: string) => void;
  onCreateMemory: (payload: {
    category: MemoryItem['category'];
    projectId?: string;
    title: string;
    content: string;
    importance?: 1 | 2 | 3 | 4 | 5;
  }) => Promise<void>;
  onDeleteMemory: (id: string) => Promise<void>;
}

interface ReminderItem {
  id: string;
  title: string;
  dueTime: string;
  completed: boolean;
}

interface CalendarEventItem {
  id: string;
  title: string;
  date: string;
  time: string;
  category: string;
}

export function PersonalDashboard({
  state,
  activeSessionId,
  onRefreshState,
  onCreateSession,
  onSelectSession,
  onCreateMemory,
  onDeleteMemory,
}: PersonalDashboardProps) {
  const [dashboardTab, setDashboardTab] = useState<'briefing' | 'memories' | 'reminders' | 'calendar' | 'search'>('briefing');
  const [searchQuery, setSearchQuery] = useState('');
  
  // Reminders state (backed by server persistence)
  const [reminders, setReminders] = useState<ReminderItem[]>(
    state.reminders ?? [
      { id: 'rem-1', title: 'Review OMEGAX Intelligence Architecture', dueTime: '10:00 AM', completed: false },
    ]
  );
  const [newReminderTitle, setNewReminderTitle] = useState('');

  // Calendar state (backed by server persistence)
  const [calendarEvents, setCalendarEvents] = useState<CalendarEventItem[]>(
    state.calendarEvents ?? [
      { id: 'cal-1', title: 'AI Engineering Sprint Review', date: '2026-12-16', time: '11:00 AM - 12:00 PM', category: 'Work' },
    ]
  );
  const [newCalTitle, setNewCalTitle] = useState('');

  // New Memory input state
  const [memTitle, setMemTitle] = useState('');
  const [memContent, setMemContent] = useState('');
  const [memProject, setMemProject] = useState('General');

  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (Array.isArray(state.reminders)) {
      setReminders(state.reminders);
    }
  }, [state.reminders]);

  useEffect(() => {
    if (Array.isArray(state.calendarEvents)) {
      setCalendarEvents(state.calendarEvents);
    }
  }, [state.calendarEvents]);

  const handleAddReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newReminderTitle.trim()) return;
    const title = newReminderTitle.trim();
    setNewReminderTitle('');
    try {
      const res = await fetch('/api/personal/reminders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title, dueTime: 'Today' }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.reminders)) setReminders(data.reminders);
        await onRefreshState();
      }
      setNotice('Reminder saved successfully.');
    } catch {
      setNotice('Failed to save reminder.');
    }
    setTimeout(() => setNotice(null), 3000);
  };

  const handleToggleReminder = async (item: ReminderItem) => {
    const nextCompleted = !item.completed;
    setReminders((prev) => prev.map((r) => (r.id === item.id ? { ...r, completed: nextCompleted } : r)));
    try {
      await fetch(`/api/personal/reminders/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ completed: nextCompleted }),
      });
      await onRefreshState();
    } catch {
      // Keep UI responsive
    }
  };

  const handleDeleteReminder = async (id: string) => {
    setReminders((prev) => prev.filter((r) => r.id !== id));
    try {
      await fetch(`/api/personal/reminders/${id}`, { method: 'DELETE' });
      await onRefreshState();
    } catch {
      // Keep UI responsive
    }
  };

  const handleAddCalendarEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCalTitle.trim()) return;
    const title = newCalTitle.trim();
    setNewCalTitle('');
    try {
      const res = await fetch('/api/personal/calendar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          date: new Date().toISOString().slice(0, 10),
          time: '02:00 PM',
          category: 'General',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.calendarEvents)) setCalendarEvents(data.calendarEvents);
        await onRefreshState();
      }
      setNotice('Calendar event saved successfully.');
    } catch {
      setNotice('Failed to save calendar event.');
    }
    setTimeout(() => setNotice(null), 3000);
  };

  const handleDeleteCalendarEvent = async (id: string) => {
    setCalendarEvents((prev) => prev.filter((ev) => ev.id !== id));
    try {
      await fetch(`/api/personal/calendar/${id}`, { method: 'DELETE' });
      await onRefreshState();
    } catch {
      // Keep UI responsive
    }
  };

  const handleSaveMemorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!memTitle.trim() || !memContent.trim()) return;
    await onCreateMemory({
      category: 'project',
      projectId: memProject,
      title: memTitle.trim(),
      content: memContent.trim(),
      importance: 5,
    });
    setMemTitle('');
    setMemContent('');
    setNotice('New memory saved and indexed successfully.');
    setTimeout(() => setNotice(null), 3000);
  };

  const filteredSessions = state.sessions.filter((s) =>
    s.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
    s.messages.some((m) => m.content.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  return (
    <div className="h-full overflow-y-auto bg-transparent px-4 py-6 text-[#F4F7F5] sm:px-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.09] pb-5">
          <div>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-white flex items-center gap-2.5">
              <Compass className="h-6 w-6 text-emerald-300" />
              <span>Personal Dashboard & Intelligence Hub</span>
            </h1>
            <p className="mt-1 text-sm text-white/60">
              Your centralized command center for long-term memory, daily briefing, reminders, calendar, and smart conversation search.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void onRefreshState()}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/[0.12] bg-white/[0.06] px-3.5 py-2 text-xs font-medium text-white/85 hover:border-emerald-400/40 transition-colors"
            >
              <RefreshCcw className="h-3.5 w-3.5 text-emerald-300" />
              <span>Refresh Hub</span>
            </button>
            <button
              type="button"
              onClick={() => void onCreateSession()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 transition-colors whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New Chat</span>
            </button>
          </div>
        </div>

        {notice && (
          <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/12 p-4 text-xs font-medium text-emerald-100 shadow-lg backdrop-blur-md animate-fadeIn">
            {notice}
          </div>
        )}

        {/* Dashboard Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b border-white/[0.08] pb-3">
          {[
            { id: 'briefing' as const, label: 'Daily Briefing', icon: Sparkles },
            { id: 'memories' as const, label: 'Long-Term & Project Memory', icon: Star },
            { id: 'reminders' as const, label: 'Smart Reminders', icon: Clock },
            { id: 'calendar' as const, label: 'Calendar Assistant', icon: Calendar },
            { id: 'search' as const, label: 'Smart Chat Search', icon: Search },
          ].map((t) => {
            const Icon = t.icon;
            const active = dashboardTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setDashboardTab(t.id)}
                className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-medium transition-all ${
                  active
                    ? 'bg-emerald-600 text-white shadow-md'
                    : 'border border-white/[0.1] bg-white/[0.04] text-white/70 hover:bg-white/[0.08] hover:text-white'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* Tab 1: Daily Briefing */}
        {dashboardTab === 'briefing' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="glass-card rounded-2xl p-5 space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-emerald-300">Active Sessions</div>
                <div className="text-3xl font-bold font-mono text-white">{state.sessions.length}</div>
                <p className="text-xs text-white/55">Conversations indexed across your workspace.</p>
              </div>
              <div className="glass-card rounded-2xl p-5 space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-emerald-300">Saved Memories</div>
                <div className="text-3xl font-bold font-mono text-white">{state.memories.length}</div>
                <p className="text-xs text-white/55">Project facts and preferences stored securely.</p>
              </div>
              <div className="glass-card rounded-2xl p-5 space-y-2">
                <div className="text-xs font-semibold uppercase tracking-wider text-emerald-300">Pending Reminders</div>
                <div className="text-3xl font-bold font-mono text-white">{reminders.filter((r) => !r.completed).length}</div>
                <p className="text-xs text-white/55">Tasks scheduled for today.</p>
              </div>
            </div>

            <div className="glass-card rounded-2xl p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-emerald-300" />
                <h2 className="font-display text-base font-semibold text-white">Daily Intelligence Briefing & Summary</h2>
              </div>
              <div className="rounded-xl border border-white/[0.09] bg-white/[0.03] p-5 space-y-3 text-sm text-white/85">
                <p>
                  Good day! Here is your synchronized briefing for today. OMEGAX has indexed <strong className="text-emerald-300">{state.memories.length} long-term memory items</strong> and <strong className="text-emerald-300">{state.sessions.length} active sessions</strong> with zero API key friction in Hindi, Hinglish, and English.
                </p>
                <div className="border-t border-white/[0.08] pt-3 space-y-2">
                  <div className="text-xs font-semibold text-emerald-200">Today&apos;s Focus &amp; Reminders:</div>
                  <ul className="list-disc pl-5 space-y-1 text-xs text-white/75">
                    {reminders.filter((r) => !r.completed).map((r) => (
                      <li key={r.id}>
                        {r.title} <span className="text-emerald-300 font-mono">({r.dueTime})</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Tab 2: Long-Term & Project Memory */}
        {dashboardTab === 'memories' && (
          <div className="space-y-6">
            <div className="glass-card rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-base font-semibold text-white">Add New Project Memory or Preference</h2>
              <form onSubmit={handleSaveMemorySubmit} className="space-y-3">
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label className="block text-xs text-white/60 mb-1">Memory Title</label>
                    <input
                      type="text"
                      value={memTitle}
                      onChange={(e) => setMemTitle(e.target.value)}
                      placeholder="e.g. Primary Tech Stack Selection"
                      className="w-full rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-xs text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-white/60 mb-1">Project Space</label>
                    <input
                      type="text"
                      value={memProject}
                      onChange={(e) => setMemProject(e.target.value)}
                      placeholder="e.g. OMEGAX Core"
                      className="w-full rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-xs text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-white/60 mb-1">Detailed Content / Context</label>
                  <textarea
                    value={memContent}
                    onChange={(e) => setMemContent(e.target.value)}
                    rows={3}
                    placeholder="Enter precise facts, decisions, or preferences to retain..."
                    className="w-full rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-xs text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 transition-colors"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Save to Memory Vault</span>
                </button>
              </form>
            </div>

            <div className="glass-card rounded-2xl p-6 space-y-4">
              <h2 className="font-display text-base font-semibold text-white">Stored Memories & Project Knowledge Base</h2>
              {state.memories.length === 0 ? (
                <p className="text-xs text-white/50">No memories stored yet. Add facts above or prompt OMEGAX to remember key details.</p>
              ) : (
                <div className="space-y-3">
                  {state.memories.map((m) => (
                    <div key={m.id} className="rounded-xl border border-white/[0.09] bg-white/[0.03] p-4 flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-white text-xs">{m.title}</span>
                          <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-mono text-emerald-300">
                            {m.category}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-white/75">{m.content}</p>
                        <div className="mt-2 flex items-center gap-3 text-[10px] text-white/45">
                          <span>Updated: {new Date(m.updatedAt).toLocaleDateString()}</span>
                          <span>Importance: {m.importance}/5</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void onDeleteMemory(m.id)}
                        className="rounded-lg p-1.5 text-white/40 hover:text-red-400"
                        aria-label="Delete memory"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Tab 3: Smart Reminders */}
        {dashboardTab === 'reminders' && (
          <div className="glass-card rounded-2xl p-6 space-y-5">
            <h2 className="font-display text-base font-semibold text-white">Smart Reminders & Task Assistant</h2>
            <form onSubmit={handleAddReminder} className="flex gap-2">
              <input
                type="text"
                value={newReminderTitle}
                onChange={(e) => setNewReminderTitle(e.target.value)}
                placeholder="Add a new reminder for today..."
                className="flex-1 rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-xs text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Reminder</span>
              </button>
            </form>

            <div className="divide-y divide-white/[0.08] overflow-hidden rounded-xl border border-white/[0.09] bg-white/[0.03]">
              {reminders.map((r) => (
                <div key={r.id} className="flex items-center justify-between p-4 text-xs">
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={r.completed}
                      onChange={() => void handleToggleReminder(r)}
                      className="h-4 w-4 rounded border-white/25 bg-white/[0.06] accent-emerald-500 cursor-pointer"
                    />
                    <div>
                      <div className={`font-semibold ${r.completed ? 'line-through text-white/40' : 'text-white'}`}>{r.title}</div>
                      <div className="text-[11px] text-emerald-300 font-mono">Due: {r.dueTime}</div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteReminder(r.id)}
                    className="rounded-lg p-1 text-white/40 hover:text-red-400"
                    aria-label="Delete reminder"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 4: Calendar Assistant */}
        {dashboardTab === 'calendar' && (
          <div className="glass-card rounded-2xl p-6 space-y-5">
            <h2 className="font-display text-base font-semibold text-white">Calendar Assistant & Schedule Manager</h2>
            <form onSubmit={(e) => void handleAddCalendarEvent(e)} className="flex gap-2">
              <input
                type="text"
                value={newCalTitle}
                onChange={(e) => setNewCalTitle(e.target.value)}
                placeholder="Schedule new calendar event..."
                className="flex-1 rounded-xl border border-white/[0.12] bg-white/[0.05] px-3 py-2 text-xs text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2 text-xs font-medium text-white hover:bg-emerald-500 whitespace-nowrap"
              >
                <Calendar className="h-3.5 w-3.5" />
                <span>Schedule Event</span>
              </button>
            </form>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {calendarEvents.map((ev) => (
                <div key={ev.id} className="rounded-xl border border-white/[0.08] bg-white/[0.03] p-4 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[10px] font-mono text-emerald-300">
                      {ev.category}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-[11px] font-mono text-white/50">{ev.date}</span>
                      <button
                        type="button"
                        onClick={() => void handleDeleteCalendarEvent(ev.id)}
                        className="rounded p-0.5 text-white/35 hover:text-red-400"
                        aria-label="Delete calendar event"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                  <div className="font-semibold text-white text-sm">{ev.title}</div>
                  <div className="text-xs text-white/60">{ev.time}</div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tab 5: Smart Chat Search */}
        {dashboardTab === 'search' && (
          <div className="glass-card rounded-2xl p-6 space-y-5">
            <h2 className="font-display text-base font-semibold text-white">Smart Semantic & Keyword Conversation Search</h2>
            <div className="relative">
              <Search className="absolute left-3.5 top-3 h-4 w-4 text-white/40" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search across all past conversations and messages..."
                className="w-full rounded-xl border border-white/[0.12] bg-white/[0.05] py-2.5 pl-10 pr-4 text-xs text-white placeholder:text-white/40 focus:border-emerald-400/60 focus:outline-none"
              />
            </div>

            <div className="space-y-3">
              {filteredSessions.map((s) => (
                <div
                  key={s.id}
                  onClick={() => onSelectSession(s.id)}
                  className="rounded-xl border border-white/[0.09] bg-white/[0.03] p-4 cursor-pointer hover:border-emerald-400/40 transition-colors"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-white text-sm">{s.title}</span>
                    <span className="text-[11px] font-mono text-emerald-300">{s.messages.length} messages</span>
                  </div>
                  <div className="mt-1 text-xs text-white/60 line-clamp-2">
                    {s.messages[s.messages.length - 1]?.content || 'Empty session'}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
