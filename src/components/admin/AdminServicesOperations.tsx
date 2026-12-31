import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Download, Trash2 } from 'lucide-react';
import { useAuth } from '../../hooks/authContext';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { buildCsvContent, LOST_FOUND_STATUSES, PLACEMENT_APP_STATUSES } from '../../lib/serviceHelpers';
import type {
  BookReservationRecord,
  EnhancedEventRecord,
  EventRegistrationRecord,
  LibraryBookRecord,
  LibraryInfoRecord,
  LostFoundClaimRecord,
  LostFoundItemRecord,
  PlacementApplicationRecord,
  PlacementOpportunityRecord,
  TransportRouteRecord,
} from '../../types/collegeServices';
import {
  openSignedServiceFile,
  ServiceEmpty,
  StatusPill,
  triggerCsvDownload,
  uploadServiceAttachment,
} from '../services/ServiceShared';

interface Props {
  section: 'lostfound' | 'events' | 'transport' | 'library' | 'placements';
  onNotify: (msg: string) => void;
}

export function AdminServicesOperations({ section, onNotify }: Props) {
  const supabase = getSupabaseClient();
  const { user } = useAuth();

  // 6. Lost & Found
  const [lfItems, setLfItems] = useState<LostFoundItemRecord[]>([]);
  const [lfClaims, setLfClaims] = useState<LostFoundClaimRecord[]>([]);

  // 7. Events + registrations
  const [events, setEvents] = useState<EnhancedEventRecord[]>([]);
  const [evRegs, setEvRegs] = useState<EventRegistrationRecord[]>([]);
  const [evTitle, setEvTitle] = useState('');
  const [evDesc, setEvDesc] = useState('');
  const [evDate, setEvDate] = useState('');
  const [evVenue, setEvVenue] = useState('');
  const [evOrg, setEvOrg] = useState('');
  const [evCap, setEvCap] = useState('');
  const [evRegOn, setEvRegOn] = useState(true);
  const [evDeadline, setEvDeadline] = useState('');
  const [evBanner, setEvBanner] = useState<File | null>(null);

  // 8. Transport
  const [routes, setRoutes] = useState<TransportRouteRecord[]>([]);
  const [rNum, setRNum] = useState('');
  const [rName, setRName] = useState('');
  const [rArea, setRArea] = useState('');
  const [rPick, setRPick] = useState('');
  const [rDrop, setRDrop] = useState('');
  const [rBus, setRBus] = useState('');
  const [rSched, setRSched] = useState('');
  const [stopDraft, setStopDraft] = useState<Record<string, string>>({});

  // 9. Library
  const [books, setBooks] = useState<LibraryBookRecord[]>([]);
  const [reservations, setReservations] = useState<BookReservationRecord[]>([]);
  const [libInfo, setLibInfo] = useState<LibraryInfoRecord>({ id: 1, timings: '', rules: '', announcement: '', guideline_path: null, guideline_name: null });
  const [bTitle, setBTitle] = useState('');
  const [bAuthor, setBAuthor] = useState('');
  const [bIsbn, setBIsbn] = useState('');
  const [bSubj, setBSubj] = useState('');
  const [bTotal, setBTotal] = useState('1');

  // 10. Placements
  const [opps, setOpps] = useState<PlacementOpportunityRecord[]>([]);
  const [apps, setApps] = useState<PlacementApplicationRecord[]>([]);
  const [pType, setPType] = useState<'placement' | 'internship'>('placement');
  const [pComp, setPComp] = useState('');
  const [pRole, setPRole] = useState('');
  const [pDesc, setPDesc] = useState('');
  const [pElig, setPElig] = useState('');
  const [pSkills, setPSkills] = useState('');
  const [pCompAmt, setPCompAmt] = useState('');
  const [pDeadline, setPDeadline] = useState('');
  const [pJdFile, setPJdFile] = useState<File | null>(null);

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    if (section === 'lostfound') {
      const [iR, cR] = await Promise.all([
        supabase.from('lost_found_items').select('*').order('created_at', { ascending: false }),
        supabase.from('lost_found_claims').select('*').order('created_at', { ascending: false }),
      ]);
      setLfItems((iR.data ?? []) as LostFoundItemRecord[]);
      setLfClaims((cR.data ?? []) as LostFoundClaimRecord[]);
    } else if (section === 'events') {
      const [eR, rR] = await Promise.all([
        supabase.from('events').select('*').order('event_date', { ascending: true }),
        supabase.from('event_registrations').select('*').eq('status', 'registered'),
      ]);
      setEvents((eR.data ?? []) as EnhancedEventRecord[]);
      setEvRegs((rR.data ?? []) as EventRegistrationRecord[]);
    } else if (section === 'transport') {
      const { data } = await supabase.from('transport_routes').select('*').order('route_number', { ascending: true });
      setRoutes((data ?? []) as TransportRouteRecord[]);
    } else if (section === 'library') {
      const [bR, rR, iR] = await Promise.all([
        supabase.from('library_books').select('*').order('title', { ascending: true }),
        supabase.from('book_reservations').select('*').order('created_at', { ascending: false }),
        supabase.from('library_info').select('*').eq('id', 1).maybeSingle(),
      ]);
      setBooks((bR.data ?? []) as LibraryBookRecord[]);
      setReservations((rR.data ?? []) as BookReservationRecord[]);
      if (iR.data) setLibInfo(iR.data as LibraryInfoRecord);
    } else if (section === 'placements') {
      const [oR, aR] = await Promise.all([
        supabase.from('placement_opportunities').select('*').order('created_at', { ascending: false }),
        supabase.from('placement_applications').select('*').order('created_at', { ascending: false }),
      ]);
      setOpps((oR.data ?? []) as PlacementOpportunityRecord[]);
      setApps((aR.data ?? []) as PlacementApplicationRecord[]);
    }
  }, [supabase, user, section]);

  useEffect(() => {
    void load();
  }, [load]);

  // --- Handlers ---
  const createEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !user) return;
    let bannerPath: string | null = null;
    if (evBanner) {
      const up = await uploadServiceAttachment({
        bucket: 'service-public-assets',
        ownerId: user.id,
        folder: 'event-banners',
        file: evBanner,
        allowedExtensions: ['jpg', 'jpeg', 'png', 'webp'],
      });
      if ('error' in up) return onNotify(up.error);
      bannerPath = up.path;
    }
    const { error } = await supabase.from('events').insert({
      title: evTitle.trim(),
      description: evDesc.trim(),
      event_date: new Date(evDate).toISOString(),
      venue: evVenue.trim(),
      organizer: evOrg.trim(),
      capacity: evCap ? Number(evCap) : null,
      registration_enabled: evRegOn,
      registration_deadline: evDeadline ? new Date(evDeadline).toISOString() : null,
      banner_path: bannerPath,
      status: 'published',
      created_by: user.id,
    });
    if (error) return onNotify(error.message);
    setEvTitle(''); setEvDesc(''); setEvDate(''); setEvVenue(''); setEvOrg(''); setEvCap(''); setEvDeadline(''); setEvBanner(null);
    onNotify('Event published.');
    await load();
  };

  const createRoute = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    const { error } = await supabase.from('transport_routes').insert({
      route_number: rNum.trim(),
      route_name: rName.trim(),
      area: rArea.trim(),
      pickup_location: rPick.trim(),
      drop_location: rDrop.trim(),
      bus_info: rBus.trim(),
      schedule_note: rSched.trim(),
      is_active: true,
    });
    if (error) return onNotify(error.message);
    setRNum(''); setRName(''); setRArea(''); setRPick(''); setRDrop(''); setRBus(''); setRSched('');
    onNotify('Bus route added.');
    await load();
  };

  const addStop = async (routeId: string) => {
    const raw = (stopDraft[routeId] ?? '').trim();
    if (!supabase || !raw) return;
    const [name, time = ''] = raw.split('|').map((s) => s.trim());
    const { error } = await supabase.from('transport_stops').insert({
      route_id: routeId,
      stop_name: name,
      stop_time: time,
      stop_order: Date.now() % 100000,
    });
    if (error) return onNotify(error.message);
    setStopDraft((p) => ({ ...p, [routeId]: '' }));
    onNotify('Stop added.');
  };

  const createBook = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    const total = Math.max(0, Number(bTotal) || 0);
    const { error } = await supabase.from('library_books').insert({
      title: bTitle.trim(),
      author: bAuthor.trim(),
      isbn: bIsbn.trim(),
      subject: bSubj.trim(),
      total_copies: total,
      available_copies: total,
    });
    if (error) return onNotify(error.message);
    setBTitle(''); setBAuthor(''); setBIsbn(''); setBSubj(''); setBTotal('1');
    onNotify('Book added to catalog.');
    await load();
  };

  const saveLibInfo = async () => {
    if (!supabase) return;
    const { error } = await supabase.from('library_info').upsert({ ...libInfo, id: 1 });
    if (error) return onNotify(error.message);
    onNotify('Library timings & rules updated.');
  };

  const createPlacement = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !user) return;
    let jdPath: string | null = null;
    let jdName: string | null = null;
    if (pJdFile) {
      const up = await uploadServiceAttachment({
        bucket: 'service-public-assets',
        ownerId: user.id,
        folder: 'jds',
        file: pJdFile,
        allowedExtensions: ['pdf'],
      });
      if ('error' in up) return onNotify(up.error);
      jdPath = up.path;
      jdName = up.name;
    }
    const { error } = await supabase.from('placement_opportunities').insert({
      opportunity_type: pType,
      company_name: pComp.trim(),
      role_title: pRole.trim(),
      description: pDesc.trim(),
      eligibility: pElig.trim(),
      required_skills: pSkills.trim(),
      compensation: pCompAmt.trim(),
      deadline: pDeadline ? new Date(pDeadline).toISOString() : null,
      jd_file_path: jdPath,
      jd_file_name: jdName,
      status: 'published',
      created_by: user.id,
    });
    if (error) return onNotify(error.message);
    setPComp(''); setPRole(''); setPDesc(''); setPElig(''); setPSkills(''); setPCompAmt(''); setPDeadline(''); setPJdFile(null);
    onNotify('Opportunity published.');
    await load();
  };

  if (section === 'lostfound') {
    return (
      <div className="space-y-4">
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-ink">Lost &amp; Found Moderation</h3>
          {lfItems.length === 0 ? <ServiceEmpty message="No submissions yet" /> : lfItems.map((item) => (
            <div key={item.id} className="space-y-2 rounded-2xl border border-border bg-surface p-3.5 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-ink">[{item.item_type.toUpperCase()}] {item.item_name}</p>
                  <p className="text-ink-subtle">{item.category} · {item.location} · {item.approx_date}</p>
                </div>
                <StatusPill status={item.status} />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {LOST_FOUND_STATUSES.map((st) => (
                  <button key={st} type="button" onClick={async () => { await supabase?.from('lost_found_items').update({ status: st }).eq('id', item.id); void load(); }} className="rounded-lg border border-border px-2 py-1 text-[11px] hover:border-accent/40">{st}</button>
                ))}
                <button type="button" onClick={async () => { if (!window.confirm('Remove item?')) return; await supabase?.from('lost_found_items').delete().eq('id', item.id); void load(); }} className="p-1 text-rose-600"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /></button>
              </div>
            </div>
          ))}
        </div>
        {lfClaims.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-ink">Submitted Claims</h4>
            {lfClaims.map((cl) => (
              <div key={cl.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-xs">
                <p className="text-ink-muted">{cl.proof_description}</p>
                <div className="flex gap-1.5">
                  <StatusPill status={cl.status} />
                  <button type="button" onClick={async () => { await supabase?.from('lost_found_claims').update({ status: 'Verified' }).eq('id', cl.id); void load(); }} className="rounded border border-emerald-500/40 px-2 py-0.5 text-[10px] text-emerald-700">Verify</button>
                  <button type="button" onClick={async () => { await supabase?.from('lost_found_claims').update({ status: 'Rejected' }).eq('id', cl.id); void load(); }} className="rounded border border-rose-500/40 px-2 py-0.5 text-[10px] text-rose-600">Reject</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (section === 'events') {
    return (
      <div className="grid gap-4 lg:grid-cols-5">
        <form onSubmit={(e) => void createEvent(e)} className="space-y-2 rounded-2xl border border-border bg-surface p-4 lg:col-span-2">
          <h3 className="text-sm font-semibold text-ink">Create Event with Registration</h3>
          <input required value={evTitle} onChange={(e) => setEvTitle(e.target.value)} placeholder="Event title" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <textarea required rows={2} value={evDesc} onChange={(e) => setEvDesc(e.target.value)} placeholder="Description" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <input required type="datetime-local" value={evDate} onChange={(e) => setEvDate(e.target.value)} className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <input required value={evVenue} onChange={(e) => setEvVenue(e.target.value)} placeholder="Venue" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <input value={evOrg} onChange={(e) => setEvOrg(e.target.value)} placeholder="Organizer" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <input type="number" min={1} value={evCap} onChange={(e) => setEvCap(e.target.value)} placeholder="Capacity (optional)" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <label className="block text-[10px] text-ink-subtle">Registration deadline (optional)</label>
          <input type="datetime-local" value={evDeadline} onChange={(e) => setEvDeadline(e.target.value)} className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <label className="flex items-center gap-2 text-xs text-ink-muted"><input type="checkbox" checked={evRegOn} onChange={(e) => setEvRegOn(e.target.checked)} />Enable registration</label>
          <input type="file" accept=".jpg,.jpeg,.png,.webp" onChange={(e) => setEvBanner(e.target.files?.[0] ?? null)} className="w-full text-[11px] text-ink-muted" />
          <button type="submit" className="w-full rounded-xl bg-accent py-2 text-xs font-semibold text-white">Publish Event</button>
        </form>
        <div className="space-y-2 lg:col-span-3">
          {events.length === 0 ? <ServiceEmpty message="No events yet" /> : events.map((ev) => {
            const participants = evRegs.filter((r) => r.event_id === ev.id);
            return (
              <div key={ev.id} className="space-y-2 rounded-2xl border border-border bg-surface p-3.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-ink">{ev.title}</p>
                    <p className="text-ink-subtle">{new Date(ev.event_date).toLocaleString()} · {participants.length}{ev.capacity ? `/${ev.capacity}` : ''} registered</p>
                  </div>
                  <StatusPill status={ev.status} />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => triggerCsvDownload(`event_${ev.id.slice(0, 6)}_participants.csv`, buildCsvContent(['Student Name', 'Registered At'], participants.map((p) => [p.student_name, p.created_at])))} className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px]"><Download className="h-3 w-3" aria-hidden="true" />Export CSV ({participants.length})</button>
                  <button type="button" onClick={async () => { await supabase?.from('events').update({ registration_enabled: !ev.registration_enabled }).eq('id', ev.id); void load(); }} className="rounded-lg border border-border px-2 py-1 text-[11px]">{ev.registration_enabled ? 'Disable Reg' : 'Enable Reg'}</button>
                  <button type="button" onClick={async () => { if (!window.confirm(`Delete "${ev.title}"?`)) return; await supabase?.from('events').delete().eq('id', ev.id); void load(); }} className="p-1 text-rose-600"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /></button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  if (section === 'transport') {
    return (
      <div className="grid gap-4 lg:grid-cols-5">
        <form onSubmit={(e) => void createRoute(e)} className="space-y-2 rounded-2xl border border-border bg-surface p-4 lg:col-span-2">
          <h3 className="text-sm font-semibold text-ink">Add Bus Route</h3>
          <input required value={rNum} onChange={(e) => setRNum(e.target.value)} placeholder="Route number (e.g., R-01)" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <input required value={rName} onChange={(e) => setRName(e.target.value)} placeholder="Route name" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <input value={rArea} onChange={(e) => setRArea(e.target.value)} placeholder="Area" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <input value={rPick} onChange={(e) => setRPick(e.target.value)} placeholder="Pickup location" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <input value={rDrop} onChange={(e) => setRDrop(e.target.value)} placeholder="Drop location" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <input value={rBus} onChange={(e) => setRBus(e.target.value)} placeholder="Bus info" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <input value={rSched} onChange={(e) => setRSched(e.target.value)} placeholder="Schedule note (e.g., 7:30 AM – 4:45 PM)" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <button type="submit" className="w-full rounded-xl bg-accent py-2 text-xs font-semibold text-white">Add Route</button>
        </form>
        <div className="space-y-2 lg:col-span-3">
          {routes.length === 0 ? <ServiceEmpty message="No transport routes yet" /> : routes.map((r) => (
            <div key={r.id} className="space-y-2 rounded-2xl border border-border bg-surface p-3.5 text-xs">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-ink">Route {r.route_number}: {r.route_name}</p>
                  <p className="text-ink-subtle">{r.pickup_location} → {r.drop_location}</p>
                </div>
                <button type="button" onClick={async () => { if (!window.confirm('Delete route?')) return; await supabase?.from('transport_routes').delete().eq('id', r.id); void load(); }} className="p-1 text-rose-600"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /></button>
              </div>
              <div className="flex gap-1.5">
                <input value={stopDraft[r.id] ?? ''} onChange={(e) => setStopDraft((p) => ({ ...p, [r.id]: e.target.value }))} placeholder="Add stop: Stop Name | 8:00 AM" className="flex-1 rounded-lg border border-border bg-surface-elevated px-2.5 py-1 text-[11px] text-ink" />
                <button type="button" onClick={() => void addStop(r.id)} className="rounded-lg border border-border px-2.5 py-1 text-[11px]">Add Stop</button>
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (section === 'library') {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 lg:grid-cols-2">
          <form onSubmit={(e) => void createBook(e)} className="space-y-2 rounded-2xl border border-border bg-surface p-4">
            <h3 className="text-sm font-semibold text-ink">Add Library Book</h3>
            <input required value={bTitle} onChange={(e) => setBTitle(e.target.value)} placeholder="Book title" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <input required value={bAuthor} onChange={(e) => setBAuthor(e.target.value)} placeholder="Author" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <div className="grid grid-cols-3 gap-2">
              <input value={bIsbn} onChange={(e) => setBIsbn(e.target.value)} placeholder="ISBN" className="rounded-xl border border-border bg-surface-elevated px-2.5 py-2 text-xs text-ink" />
              <input value={bSubj} onChange={(e) => setBSubj(e.target.value)} placeholder="Subject" className="rounded-xl border border-border bg-surface-elevated px-2.5 py-2 text-xs text-ink" />
              <input type="number" min={0} value={bTotal} onChange={(e) => setBTotal(e.target.value)} placeholder="Copies" className="rounded-xl border border-border bg-surface-elevated px-2.5 py-2 text-xs text-ink" />
            </div>
            <button type="submit" className="w-full rounded-xl bg-accent py-2 text-xs font-semibold text-white">Add Book</button>
          </form>

          <div className="space-y-2 rounded-2xl border border-border bg-surface p-4">
            <h3 className="text-sm font-semibold text-ink">Library Timings &amp; Rules</h3>
            <textarea rows={2} value={libInfo.timings} onChange={(e) => setLibInfo((p) => ({ ...p, timings: e.target.value }))} placeholder="Timings..." className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <textarea rows={2} value={libInfo.rules} onChange={(e) => setLibInfo((p) => ({ ...p, rules: e.target.value }))} placeholder="Borrowing rules..." className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <input value={libInfo.announcement} onChange={(e) => setLibInfo((p) => ({ ...p, announcement: e.target.value }))} placeholder="Announcement (optional)" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <button type="button" onClick={() => void saveLibInfo()} className="w-full rounded-xl bg-accent py-2 text-xs font-semibold text-white">Save Library Info</button>
          </div>
        </div>

        <div className="space-y-2">
          <h4 className="text-xs font-semibold text-ink">Catalog ({books.length})</h4>
          {books.map((b) => (
            <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-xs">
              <div>
                <p className="font-semibold text-ink">{b.title}</p>
                <p className="text-ink-subtle">{b.author} · {b.available_copies}/{b.total_copies} available</p>
              </div>
              <div className="flex gap-1.5">
                <button type="button" onClick={async () => { if (b.available_copies <= 0) return; await supabase?.from('library_books').update({ available_copies: b.available_copies - 1 }).eq('id', b.id); void load(); }} className="rounded border border-border px-2 py-0.5">-1</button>
                <button type="button" onClick={async () => { if (b.available_copies >= b.total_copies) return; await supabase?.from('library_books').update({ available_copies: b.available_copies + 1 }).eq('id', b.id); void load(); }} className="rounded border border-border px-2 py-0.5">+1</button>
                <button type="button" onClick={async () => { if (!window.confirm('Delete book?')) return; await supabase?.from('library_books').delete().eq('id', b.id); void load(); }} className="p-1 text-rose-600"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /></button>
              </div>
            </div>
          ))}
        </div>

        {reservations.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-ink">Reservations ({reservations.length})</h4>
            {reservations.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-xs">
                <StatusPill status={r.status} />
                <div className="flex flex-wrap gap-1.5">
                  {(['Approved', 'Issued', 'Returned', 'Rejected'] as const).map((st) => (
                    <button key={st} type="button" onClick={async () => { await supabase?.from('book_reservations').update({ status: st }).eq('id', r.id); void load(); }} className="rounded border border-border px-2 py-0.5 text-[11px]">{st}</button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // 10. Placements
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-5">
        <form onSubmit={(e) => void createPlacement(e)} className="space-y-2 rounded-2xl border border-border bg-surface p-4 lg:col-span-2">
          <h3 className="text-sm font-semibold text-ink">Post Placement / Internship</h3>
          <select value={pType} onChange={(e) => setPType(e.target.value as 'placement' | 'internship')} className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink">
            <option value="placement">Placement</option>
            <option value="internship">Internship</option>
          </select>
          <input required value={pComp} onChange={(e) => setPComp(e.target.value)} placeholder="Company name" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <input required value={pRole} onChange={(e) => setPRole(e.target.value)} placeholder="Role title" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <textarea required rows={2} value={pDesc} onChange={(e) => setPDesc(e.target.value)} placeholder="Job description" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <input value={pElig} onChange={(e) => setPElig(e.target.value)} placeholder="Eligibility criteria" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <input value={pSkills} onChange={(e) => setPSkills(e.target.value)} placeholder="Required skills" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <input value={pCompAmt} onChange={(e) => setPCompAmt(e.target.value)} placeholder="CTC / Stipend (official)" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <input type="datetime-local" value={pDeadline} onChange={(e) => setPDeadline(e.target.value)} className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
          <input type="file" accept=".pdf" onChange={(e) => setPJdFile(e.target.files?.[0] ?? null)} className="w-full text-[11px] text-ink-muted" />
          <button type="submit" className="w-full rounded-xl bg-accent py-2 text-xs font-semibold text-white">Publish Opportunity</button>
        </form>

        <div className="space-y-3 lg:col-span-3">
          {opps.length === 0 ? <ServiceEmpty message="No opportunities posted yet" /> : opps.map((o) => {
            const oppApps = apps.filter((a) => a.opportunity_id === o.id);
            return (
              <div key={o.id} className="space-y-2 rounded-2xl border border-border bg-surface p-3.5 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-ink">{o.role_title} — {o.company_name}</p>
                    <p className="text-ink-subtle capitalize">{o.opportunity_type} · {oppApps.length} applications</p>
                  </div>
                  <StatusPill status={o.status} />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <button type="button" onClick={() => triggerCsvDownload(`applications_${o.company_name.replace(/\W+/g, '_')}.csv`, buildCsvContent(['Name', 'Email', 'Department', 'Status', 'Applied At'], oppApps.map((a) => [a.student_name, a.student_email, a.department, a.status, a.created_at])))} className="inline-flex items-center gap-1 rounded border border-border px-2 py-1 text-[11px]"><Download className="h-3 w-3" aria-hidden="true" />Export Apps CSV</button>
                  <button type="button" onClick={async () => { await supabase?.from('placement_opportunities').update({ status: o.status === 'published' ? 'closed' : 'published' }).eq('id', o.id); void load(); }} className="rounded border border-border px-2 py-1 text-[11px]">{o.status === 'published' ? 'Close' : 'Reopen'}</button>
                </div>
                {oppApps.map((a) => (
                  <div key={a.id} className="rounded-xl border border-border bg-surface-elevated p-2.5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium text-ink">{a.student_name} ({a.department})</span>
                      <StatusPill status={a.status} />
                    </div>
                    {a.resume_path && (
                      <button type="button" onClick={async () => { const url = await openSignedServiceFile('service-private-docs', a.resume_path!); if (url) window.open(url, '_blank', 'noopener,noreferrer'); }} className="text-[11px] text-accent hover:underline">Download Resume ({a.resume_name ?? 'PDF'})</button>
                    )}
                    <div className="flex flex-wrap gap-1">
                      {PLACEMENT_APP_STATUSES.map((st) => (
                        <button key={st} type="button" onClick={async () => { await supabase?.from('placement_applications').update({ status: st }).eq('id', a.id); void load(); }} className="rounded border border-border px-1.5 py-0.5 text-[10px]">{st}</button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
