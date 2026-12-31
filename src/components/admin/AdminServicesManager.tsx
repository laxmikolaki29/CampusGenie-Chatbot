import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  BookMarked,
  Briefcase,
  Building2,
  CalendarDays,
  CalendarRange,
  ClipboardList,
  Download,
  FileBadge2,
  Megaphone,
  PartyPopper,
  SearchCheck,
  Trash2,
  Users,
} from 'lucide-react';
import { useAuth } from '../../hooks/authContext';
import { getSupabaseClient } from '../../lib/supabaseClient';
import {
  ACADEMIC_CATEGORIES,
  CERTIFICATE_STATUSES,
  COMPLAINT_STATUSES,
  hasDateOverlap,
  NOTICE_CATEGORIES,
} from '../../lib/serviceHelpers';
import type {
  AcademicEventCategory,
  AcademicEventRecord,
  CertificateRequestRecord,
  CertificateStatus,
  ComplaintRecord,
  ComplaintStatus,
  FacultyRecord,
  NoticeCategory,
  NoticeRecord,
} from '../../types/collegeServices';
import {
  isTableMissingError,
  MissingMigrationBanner,
  openSignedServiceFile,
  ServiceEmpty,
  StatusPill,
  uploadServiceAttachment,
} from '../services/ServiceShared';
import { AdminServicesOperations } from './AdminServicesOperations';

type ServiceAdminTab =
  | 'notices'
  | 'calendar'
  | 'certificates'
  | 'complaints'
  | 'faculty'
  | 'lostfound'
  | 'events'
  | 'transport'
  | 'library'
  | 'placements';

const SERVICE_TABS: Array<{ id: ServiceAdminTab; label: string; icon: typeof Megaphone }> = [
  { id: 'notices', label: 'Notice Mgmt', icon: Megaphone },
  { id: 'calendar', label: 'Academic Calendar', icon: CalendarRange },
  { id: 'certificates', label: 'Certificates', icon: FileBadge2 },
  { id: 'complaints', label: 'Complaints', icon: ClipboardList },
  { id: 'faculty', label: 'Faculty', icon: Users },
  { id: 'lostfound', label: 'Lost & Found', icon: SearchCheck },
  { id: 'events', label: 'Event Mgmt', icon: PartyPopper },
  { id: 'transport', label: 'Transport', icon: Building2 },
  { id: 'library', label: 'Library', icon: BookMarked },
  { id: 'placements', label: 'Placements', icon: Briefcase },
];

export function AdminServicesManager({
  onNotify,
}: {
  onNotify: (msg: string) => void;
}) {
  const supabase = getSupabaseClient();
  const { user } = useAuth();
  const [subTab, setSubTab] = useState<ServiceAdminTab>('notices');
  const [missingTable, setMissingTable] = useState(false);

  // Summary counts
  const [counts, setCounts] = useState({
    notices: 0,
    pendingCerts: 0,
    pendingComplaints: 0,
    pendingLF: 0,
    totalBooks: 0,
    activePlacements: 0,
  });

  // Service 1: Notices
  const [notices, setNotices] = useState<NoticeRecord[]>([]);
  const [nTitle, setNTitle] = useState('');
  const [nContent, setNContent] = useState('');
  const [nCat, setNCat] = useState<NoticeCategory>('General');
  const [nDept, setNDept] = useState('All');
  const [nPinned, setNPinned] = useState(false);
  const [nExpires, setNExpires] = useState('');
  const [nFile, setNFile] = useState<File | null>(null);

  // Service 2: Academic Calendar
  const [calEvents, setCalEvents] = useState<AcademicEventRecord[]>([]);
  const [cTitle, setCTitle] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cCat, setCCat] = useState<AcademicEventCategory>('Academic');
  const [cDept, setCDept] = useState('All');
  const [cStart, setCStart] = useState('');
  const [cEnd, setCEnd] = useState('');
  const [cFile, setCFile] = useState<File | null>(null);

  // Service 3: Certificates
  const [certs, setCerts] = useState<CertificateRequestRecord[]>([]);
  const [certFilter, setCertFilter] = useState('All');
  const [certRemarks, setCertRemarks] = useState<Record<string, string>>({});

  // Service 4: Complaints
  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [compFilter, setCompFilter] = useState('All');
  const [compResponse, setCompResponse] = useState<Record<string, string>>({});
  const [compAssign, setCompAssign] = useState<Record<string, string>>({});
  const [internalNotes, setInternalNotes] = useState<Record<string, Array<{ id: string; note: string; created_at: string }>>>({});
  const [newInternalNote, setNewInternalNote] = useState<Record<string, string>>({});

  // Service 5: Faculty
  const [faculty, setFaculty] = useState<FacultyRecord[]>([]);
  const [fName, setFName] = useState('');
  const [fDesig, setFDesig] = useState('');
  const [fDept, setFDept] = useState('');
  const [fQual, setFQual] = useState('');
  const [fSpec, setFSpec] = useState('');
  const [fEmail, setFEmail] = useState('');
  const [fOffice, setFOffice] = useState('');
  const [fHours, setFHours] = useState('');
  const [fPhoto, setFPhoto] = useState<File | null>(null);

  const loadCore = useCallback(async () => {
    if (!supabase || !user) return;
    const [nR, calR, certR, compR, facR, lfCountR, bookCountR, plCountR] = await Promise.all([
      supabase.from('notices').select('*').order('created_at', { ascending: false }),
      supabase.from('academic_events').select('*').order('start_at', { ascending: true }),
      supabase.from('certificate_requests').select('*').order('created_at', { ascending: false }),
      supabase.from('complaints').select('*').order('created_at', { ascending: false }),
      supabase.from('faculty_directory').select('*').order('full_name', { ascending: true }),
      supabase.from('lost_found_items').select('id', { count: 'exact', head: true }).eq('status', 'Pending Approval'),
      supabase.from('library_books').select('id', { count: 'exact', head: true }),
      supabase.from('placement_opportunities').select('id', { count: 'exact', head: true }).eq('status', 'published'),
    ]);
    if (isTableMissingError(nR.error)) {
      setMissingTable(true);
      return;
    }
    setMissingTable(false);
    const nList = (nR.data ?? []) as NoticeRecord[];
    const certList = (certR.data ?? []) as CertificateRequestRecord[];
    const compList = (compR.data ?? []) as ComplaintRecord[];
    setNotices(nList);
    setCalEvents((calR.data ?? []) as AcademicEventRecord[]);
    setCerts(certList);
    setComplaints(compList);
    setFaculty((facR.data ?? []) as FacultyRecord[]);
    setCounts({
      notices: nList.length,
      pendingCerts: certList.filter((c) => ['Submitted', 'Under Review', 'Processing'].includes(c.status)).length,
      pendingComplaints: compList.filter((c) => !['Resolved', 'Closed', 'Rejected'].includes(c.status)).length,
      pendingLF: lfCountR.count ?? 0,
      totalBooks: bookCountR.count ?? 0,
      activePlacements: plCountR.count ?? 0,
    });

    // Load admin-only internal notes for complaints
    if (compList.length > 0) {
      const { data: noteRows } = await supabase
        .from('complaint_admin_notes')
        .select('id, complaint_id, note, created_at')
        .order('created_at', { ascending: false });
      if (noteRows) {
        const grouped: Record<string, Array<{ id: string; note: string; created_at: string }>> = {};
        for (const row of noteRows as Array<{ id: string; complaint_id: string; note: string; created_at: string }>) {
          grouped[row.complaint_id] = [...(grouped[row.complaint_id] ?? []), row];
        }
        setInternalNotes(grouped);
      }
    }
  }, [supabase, user]);

  useEffect(() => {
    void loadCore();
  }, [loadCore]);

  // --- Notice Handlers ---
  const createNotice = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !user) return;
    let attachmentPath: string | null = null;
    let attachmentName: string | null = null;
    if (nFile) {
      const up = await uploadServiceAttachment({
        bucket: 'service-public-assets',
        ownerId: user.id,
        folder: 'notices',
        file: nFile,
        allowedExtensions: ['pdf'],
      });
      if ('error' in up) return onNotify(up.error);
      attachmentPath = up.path;
      attachmentName = up.name;
    }
    const { error } = await supabase.from('notices').insert({
      title: nTitle.trim(),
      content: nContent.trim(),
      category: nCat,
      department_target: nDept.trim() || 'All',
      is_pinned: nPinned,
      status: 'published',
      expires_at: nExpires ? new Date(nExpires).toISOString() : null,
      attachment_path: attachmentPath,
      attachment_name: attachmentName,
      created_by: user.id,
    });
    if (error) return onNotify(error.message);
    setNTitle('');
    setNContent('');
    setNExpires('');
    setNFile(null);
    setNPinned(false);
    onNotify('Notice published.');
    await loadCore();
  };

  // --- Academic Calendar Handlers ---
  const createCalendarEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !user) return;
    if (Date.parse(cEnd) < Date.parse(cStart)) {
      return onNotify('End date cannot be earlier than start date.');
    }
    const overlap = calEvents.find(
      (ev) => ev.category === cCat && ev.department === cDept && hasDateOverlap(cStart, cEnd, ev.start_at, ev.end_at),
    );
    if (overlap && !window.confirm(`Date overlaps with "${overlap.title}". Add anyway?`)) {
      return;
    }
    let attachmentPath: string | null = null;
    let attachmentName: string | null = null;
    if (cFile) {
      const up = await uploadServiceAttachment({
        bucket: 'service-public-assets',
        ownerId: user.id,
        folder: 'calendar',
        file: cFile,
        allowedExtensions: ['pdf'],
      });
      if ('error' in up) return onNotify(up.error);
      attachmentPath = up.path;
      attachmentName = up.name;
    }
    const { error } = await supabase.from('academic_events').insert({
      title: cTitle.trim(),
      description: cDesc.trim(),
      category: cCat,
      department: cDept.trim() || 'All',
      start_at: new Date(cStart).toISOString(),
      end_at: new Date(cEnd).toISOString(),
      attachment_path: attachmentPath,
      attachment_name: attachmentName,
      status: 'published',
      created_by: user.id,
    });
    if (error) return onNotify(error.message);
    setCTitle('');
    setCDesc('');
    setCStart('');
    setCEnd('');
    setCFile(null);
    onNotify('Academic calendar event published.');
    await loadCore();
  };

  // --- Certificate Handlers ---
  const updateCertificateStatus = async (req: CertificateRequestRecord, nextStatus: CertificateStatus) => {
    if (!supabase) return;
    const remark = (certRemarks[req.id] ?? '').trim();
    const patch: Record<string, unknown> = { status: nextStatus };
    if (nextStatus === 'Rejected') patch.rejection_reason = remark || 'Rejected by administration.';
    else if (remark) patch.admin_remarks = remark;
    const { error } = await supabase.from('certificate_requests').update(patch).eq('id', req.id);
    if (error) return onNotify(error.message);
    onNotify(`Certificate request marked "${nextStatus}". Student notified in-app.`);
    await loadCore();
  };

  const uploadIssuedCertificate = async (req: CertificateRequestRecord, file: File) => {
    if (!supabase) return;
    const up = await uploadServiceAttachment({
      bucket: 'service-private-docs',
      ownerId: req.user_id,
      folder: 'issued-certificates',
      file,
      allowedExtensions: ['pdf'],
    });
    if ('error' in up) return onNotify(up.error);
    const { error } = await supabase
      .from('certificate_requests')
      .update({ issued_file_path: up.path, issued_file_name: up.name, status: 'Ready for Collection' })
      .eq('id', req.id);
    if (error) return onNotify(error.message);
    onNotify('Issued certificate uploaded privately.');
    await loadCore();
  };

  // --- Complaint Handlers ---
  const updateComplaint = async (c: ComplaintRecord, status: ComplaintStatus) => {
    if (!supabase) return;
    const patch: Record<string, unknown> = { status };
    if (compResponse[c.id]?.trim()) patch.admin_response = compResponse[c.id].trim();
    if (compAssign[c.id]?.trim()) patch.assigned_department = compAssign[c.id].trim();
    const { error } = await supabase.from('complaints').update(patch).eq('id', c.id);
    if (error) return onNotify(error.message);
    onNotify(`Complaint updated to "${status}".`);
    await loadCore();
  };

  const addInternalNote = async (complaintId: string) => {
    const note = (newInternalNote[complaintId] ?? '').trim();
    if (!supabase || !user || !note) return;
    const { error } = await supabase
      .from('complaint_admin_notes')
      .insert({ complaint_id: complaintId, author_id: user.id, note });
    if (error) return onNotify(error.message);
    setNewInternalNote((p) => ({ ...p, [complaintId]: '' }));
    onNotify('Internal staff note saved (hidden from students).');
    await loadCore();
  };

  // --- Faculty Handlers ---
  const createFaculty = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !user) return;
    let photoPath: string | null = null;
    if (fPhoto) {
      const up = await uploadServiceAttachment({
        bucket: 'service-public-assets',
        ownerId: user.id,
        folder: 'faculty',
        file: fPhoto,
        allowedExtensions: ['jpg', 'jpeg', 'png', 'webp'],
      });
      if ('error' in up) return onNotify(up.error);
      photoPath = up.path;
    }
    const { error } = await supabase.from('faculty_directory').insert({
      full_name: fName.trim(),
      designation: fDesig.trim(),
      department: fDept.trim(),
      qualification: fQual.trim(),
      specialization: fSpec.trim(),
      official_email: fEmail.trim(),
      office_location: fOffice.trim(),
      consultation_hours: fHours.trim(),
      photo_path: photoPath,
      is_active: true,
    });
    if (error) return onNotify(error.message);
    setFName('');
    setFDesig('');
    setFDept('');
    setFQual('');
    setFSpec('');
    setFEmail('');
    setFOffice('');
    setFHours('');
    setFPhoto(null);
    onNotify('Faculty profile added.');
    await loadCore();
  };

  return (
    <div className="space-y-4">
      {missingTable && <MissingMigrationBanner />}

      {/* Cross-service summary metrics */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Notices', value: counts.notices },
          { label: 'Pending Certs', value: counts.pendingCerts },
          { label: 'Open Complaints', value: counts.pendingComplaints },
          { label: 'L&F Pending', value: counts.pendingLF },
          { label: 'Library Books', value: counts.totalBooks },
          { label: 'Live Drives', value: counts.activePlacements },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-border bg-surface p-3">
            <p className="text-[11px] text-ink-subtle">{kpi.label}</p>
            <p className="mt-1 text-lg font-semibold text-ink">{kpi.value}</p>
          </div>
        ))}
      </div>

      {/* 10 Service Admin Sub-Tabs */}
      <div className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-surface-elevated p-1">
        {SERVICE_TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
              subTab === id
                ? 'bg-accent text-white shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
            {label}
          </button>
        ))}
      </div>

      {/* 1. NOTICE MANAGEMENT */}
      {subTab === 'notices' && (
        <div className="grid gap-4 lg:grid-cols-5">
          <form onSubmit={(e) => void createNotice(e)} className="space-y-2.5 rounded-2xl border border-border bg-surface p-4 lg:col-span-2">
            <h3 className="text-sm font-semibold text-ink">Publish Notice</h3>
            <input required value={nTitle} onChange={(e) => setNTitle(e.target.value)} placeholder="Notice title" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <textarea required rows={3} value={nContent} onChange={(e) => setNContent(e.target.value)} placeholder="Notice details..." className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <div className="grid grid-cols-2 gap-2">
              <select value={nCat} onChange={(e) => setNCat(e.target.value as NoticeCategory)} className="rounded-xl border border-border bg-surface-elevated px-2.5 py-2 text-xs text-ink">
                {NOTICE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input value={nDept} onChange={(e) => setNDept(e.target.value)} placeholder="Department (All)" className="rounded-xl border border-border bg-surface-elevated px-2.5 py-2 text-xs text-ink" />
            </div>
            <input type="datetime-local" value={nExpires} onChange={(e) => setNExpires(e.target.value)} className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <label className="flex items-center gap-2 text-xs text-ink-muted">
              <input type="checkbox" checked={nPinned} onChange={(e) => setNPinned(e.target.checked)} />
              Pin important notice
            </label>
            <input type="file" accept=".pdf" onChange={(e) => setNFile(e.target.files?.[0] ?? null)} className="w-full text-[11px] text-ink-muted" />
            <button type="submit" className="w-full rounded-xl bg-accent py-2 text-xs font-semibold text-white">Publish Notice</button>
          </form>

          <div className="space-y-2 lg:col-span-3">
            {notices.length === 0 ? <ServiceEmpty message="No notices created yet" /> : notices.map((n) => (
              <div key={n.id} className="rounded-2xl border border-border bg-surface p-3.5 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-ink">{n.is_pinned ? '📌 ' : ''}{n.title}</p>
                    <p className="text-ink-subtle">{n.category} · {n.department_target}</p>
                  </div>
                  <StatusPill status={n.status} />
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <button type="button" onClick={async () => { await supabase?.from('notices').update({ is_pinned: !n.is_pinned }).eq('id', n.id); void loadCore(); }} className="rounded-lg border border-border px-2 py-1 text-[11px]">{n.is_pinned ? 'Unpin' : 'Pin'}</button>
                  <button type="button" onClick={async () => { await supabase?.from('notices').update({ status: n.status === 'published' ? 'unpublished' : 'published' }).eq('id', n.id); void loadCore(); }} className="rounded-lg border border-border px-2 py-1 text-[11px]">{n.status === 'published' ? 'Unpublish' : 'Publish'}</button>
                  <button type="button" onClick={async () => { if (!window.confirm(`Delete "${n.title}"?`)) return; await supabase?.from('notices').delete().eq('id', n.id); void loadCore(); }} className="rounded-lg p-1 text-rose-600"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /></button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 2. ACADEMIC CALENDAR MANAGEMENT */}
      {subTab === 'calendar' && (
        <div className="grid gap-4 lg:grid-cols-5">
          <form onSubmit={(e) => void createCalendarEvent(e)} className="space-y-2.5 rounded-2xl border border-border bg-surface p-4 lg:col-span-2">
            <h3 className="flex items-center gap-1.5 text-sm font-semibold text-ink"><CalendarDays className="h-4 w-4 text-accent" aria-hidden="true" />Add Academic Event</h3>
            <input required value={cTitle} onChange={(e) => setCTitle(e.target.value)} placeholder="Title" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <textarea rows={2} value={cDesc} onChange={(e) => setCDesc(e.target.value)} placeholder="Description" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <div className="grid grid-cols-2 gap-2">
              <select value={cCat} onChange={(e) => setCCat(e.target.value as AcademicEventCategory)} className="rounded-xl border border-border bg-surface-elevated px-2.5 py-2 text-xs text-ink">
                {ACADEMIC_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input value={cDept} onChange={(e) => setCDept(e.target.value)} placeholder="Department" className="rounded-xl border border-border bg-surface-elevated px-2.5 py-2 text-xs text-ink" />
            </div>
            <label className="block text-[10px] text-ink-subtle">Start</label>
            <input required type="datetime-local" value={cStart} onChange={(e) => setCStart(e.target.value)} className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <label className="block text-[10px] text-ink-subtle">End</label>
            <input required type="datetime-local" value={cEnd} onChange={(e) => setCEnd(e.target.value)} className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <input type="file" accept=".pdf" onChange={(e) => setCFile(e.target.files?.[0] ?? null)} className="w-full text-[11px] text-ink-muted" />
            <button type="submit" className="w-full rounded-xl bg-accent py-2 text-xs font-semibold text-white">Save &amp; Publish</button>
          </form>

          <div className="space-y-2 lg:col-span-3">
            {calEvents.length === 0 ? <ServiceEmpty message="No academic events yet" /> : calEvents.map((ev) => (
              <div key={ev.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface p-3.5 text-xs">
                <div>
                  <p className="font-semibold text-ink">{ev.title}</p>
                  <p className="text-ink-subtle">{ev.category} · {new Date(ev.start_at).toLocaleDateString()} – {new Date(ev.end_at).toLocaleDateString()}</p>
                </div>
                <button type="button" onClick={async () => { if (!window.confirm(`Delete "${ev.title}"?`)) return; await supabase?.from('academic_events').delete().eq('id', ev.id); void loadCore(); }} className="rounded-lg p-1 text-rose-600"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /></button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. CERTIFICATE REQUEST MANAGEMENT */}
      {subTab === 'certificates' && (
        <div className="space-y-3">
          <select value={certFilter} onChange={(e) => setCertFilter(e.target.value)} className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs text-ink">
            <option value="All">All statuses</option>
            {CERTIFICATE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          {certs.filter((c) => certFilter === 'All' || c.status === certFilter).length === 0 ? (
            <ServiceEmpty message="No certificate requests found" />
          ) : certs.filter((c) => certFilter === 'All' || c.status === certFilter).map((req) => (
            <div key={req.id} className="space-y-2 rounded-2xl border border-border bg-surface p-4 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-ink">{req.certificate_type} — {req.student_name} ({req.student_id_number})</p>
                  <p className="text-ink-subtle">{req.department} · {req.course_semester} · Purpose: {req.purpose}</p>
                </div>
                <StatusPill status={req.status} />
              </div>
              {req.supporting_doc_path && (
                <button type="button" onClick={async () => { const url = await openSignedServiceFile('service-private-docs', req.supporting_doc_path!); if (url) window.open(url, '_blank', 'noopener,noreferrer'); }} className="inline-flex items-center gap-1 text-accent hover:underline"><Download className="h-3 w-3" aria-hidden="true" />Supporting doc</button>
              )}
              <input value={certRemarks[req.id] ?? ''} onChange={(e) => setCertRemarks((p) => ({ ...p, [req.id]: e.target.value }))} placeholder="Remarks or rejection reason..." className="w-full rounded-lg border border-border bg-surface-elevated px-2.5 py-1.5 text-xs text-ink" />
              <div className="flex flex-wrap items-center gap-1.5">
                {(['Under Review', 'Processing', 'Approved', 'Ready for Collection', 'Completed', 'Rejected'] as const).map((st) => (
                  <button key={st} type="button" onClick={() => void updateCertificateStatus(req, st)} className="rounded-lg border border-border px-2 py-1 text-[11px] hover:border-accent/40 hover:text-accent">{st}</button>
                ))}
                <label className="cursor-pointer rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white">
                  Upload Issued PDF
                  <input type="file" accept=".pdf" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) void uploadIssuedCertificate(req, f); }} />
                </label>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 4. COMPLAINT MANAGEMENT */}
      {subTab === 'complaints' && (
        <div className="space-y-3">
          <select value={compFilter} onChange={(e) => setCompFilter(e.target.value)} className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs text-ink">
            <option value="All">All statuses</option>
            {COMPLAINT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          {complaints.filter((c) => compFilter === 'All' || c.status === compFilter).length === 0 ? (
            <ServiceEmpty message="No complaints found" />
          ) : complaints.filter((c) => compFilter === 'All' || c.status === compFilter).map((c) => (
            <div key={c.id} className="space-y-2 rounded-2xl border border-border bg-surface p-4 text-xs">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-ink">{c.title}</p>
                  <p className="text-ink-subtle">{c.category} · {c.priority} Priority {c.assigned_department ? `· Assigned: ${c.assigned_department}` : ''}</p>
                </div>
                <StatusPill status={c.status} />
              </div>
              <p className="text-ink-muted">{c.description}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                <input value={compAssign[c.id] ?? c.assigned_department ?? ''} onChange={(e) => setCompAssign((p) => ({ ...p, [c.id]: e.target.value }))} placeholder="Assign department..." className="rounded-lg border border-border bg-surface-elevated px-2.5 py-1.5 text-xs text-ink" />
                <input value={compResponse[c.id] ?? c.admin_response ?? ''} onChange={(e) => setCompResponse((p) => ({ ...p, [c.id]: e.target.value }))} placeholder="Public response to student..." className="rounded-lg border border-border bg-surface-elevated px-2.5 py-1.5 text-xs text-ink" />
              </div>
              <div className="flex flex-wrap gap-1.5">
                {COMPLAINT_STATUSES.map((st) => (
                  <button key={st} type="button" onClick={() => void updateComplaint(c, st)} className="rounded-lg border border-border px-2 py-1 text-[11px] hover:border-accent/40 hover:text-accent">{st}</button>
                ))}
              </div>
              {/* Separate admin-only internal staff notes */}
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-2.5 space-y-1.5">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-200">Internal Admin Notes (hidden from student)</p>
                {(internalNotes[c.id] ?? []).map((n) => (
                  <p key={n.id} className="text-[11px] text-ink-muted">• {n.note}</p>
                ))}
                <div className="flex gap-1.5">
                  <input value={newInternalNote[c.id] ?? ''} onChange={(e) => setNewInternalNote((p) => ({ ...p, [c.id]: e.target.value }))} placeholder="Add internal note..." className="flex-1 rounded-lg border border-border bg-surface px-2 py-1 text-[11px] text-ink" />
                  <button type="button" onClick={() => void addInternalNote(c.id)} className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white">Save</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* 5. FACULTY MANAGEMENT */}
      {subTab === 'faculty' && (
        <div className="grid gap-4 lg:grid-cols-5">
          <form onSubmit={(e) => void createFaculty(e)} className="space-y-2 rounded-2xl border border-border bg-surface p-4 lg:col-span-2">
            <h3 className="text-sm font-semibold text-ink">Add Faculty Profile</h3>
            <input required value={fName} onChange={(e) => setFName(e.target.value)} placeholder="Full name" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <input required value={fDesig} onChange={(e) => setFDesig(e.target.value)} placeholder="Designation" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <input required value={fDept} onChange={(e) => setFDept(e.target.value)} placeholder="Department" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <input value={fQual} onChange={(e) => setFQual(e.target.value)} placeholder="Qualification" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <input value={fSpec} onChange={(e) => setFSpec(e.target.value)} placeholder="Specialization" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <input value={fEmail} onChange={(e) => setFEmail(e.target.value)} placeholder="Official institutional email" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <input value={fOffice} onChange={(e) => setFOffice(e.target.value)} placeholder="Office location" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <input value={fHours} onChange={(e) => setFHours(e.target.value)} placeholder="Consultation hours" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <input type="file" accept=".jpg,.jpeg,.png,.webp" onChange={(e) => setFPhoto(e.target.files?.[0] ?? null)} className="w-full text-[11px] text-ink-muted" />
            <button type="submit" className="w-full rounded-xl bg-accent py-2 text-xs font-semibold text-white">Add Faculty</button>
          </form>
          <div className="space-y-2 lg:col-span-3">
            {faculty.length === 0 ? <ServiceEmpty message="No faculty records yet" /> : faculty.map((f) => (
              <div key={f.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface p-3.5 text-xs">
                <div>
                  <p className="font-semibold text-ink">{f.full_name}</p>
                  <p className="text-ink-subtle">{f.designation} · {f.department}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <button type="button" onClick={async () => { await supabase?.from('faculty_directory').update({ is_active: !f.is_active }).eq('id', f.id); void loadCore(); }} className="rounded-lg border border-border px-2 py-1 text-[11px]">{f.is_active ? 'Deactivate' : 'Activate'}</button>
                  <button type="button" onClick={async () => { if (!window.confirm(`Delete "${f.full_name}"?`)) return; await supabase?.from('faculty_directory').delete().eq('id', f.id); void loadCore(); }} className="rounded-lg p-1 text-rose-600"><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /></button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 6-10: Operations Sub-Module */}
      {(['lostfound', 'events', 'transport', 'library', 'placements'] as const).includes(subTab as 'lostfound') && (
        <AdminServicesOperations
          section={subTab as 'lostfound' | 'events' | 'transport' | 'library' | 'placements'}
          onNotify={(msg) => {
            onNotify(msg);
            void loadCore();
          }}
        />
      )}
    </div>
  );
}
