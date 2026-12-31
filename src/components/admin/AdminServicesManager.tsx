import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  BookMarked,
  CalendarRange,
  CheckCircle2,
  ClipboardList,
  Download,
  Loader2,
  Megaphone,
  Pencil,
  Trash2,
} from 'lucide-react';
import { useAuth } from '../../hooks/authContext';
import { getSupabaseClient } from '../../lib/supabaseClient';
import {
  ACADEMIC_CATEGORIES,
  COMPLAINT_CATEGORIES,
  COMPLAINT_STATUSES,
  deriveLibraryAvailabilityStatus,
  formatServiceError,
  hasDateOverlap,
  LIBRARY_AVAILABILITY_STATUSES,
  NOTICE_CATEGORIES,
  validateNoticeFields,
} from '../../lib/serviceHelpers';
import type {
  AcademicEventCategory,
  AcademicEventRecord,
  ComplaintRecord,
  ComplaintStatus,
  LibraryAvailabilityStatus,
  LibraryBookRecord,
  LibraryInfoRecord,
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

type ServiceAdminTab = 'notices' | 'calendar' | 'complaints' | 'library';

const SERVICE_TABS: Array<{ id: ServiceAdminTab; label: string; icon: typeof Megaphone }> = [
  { id: 'notices', label: 'Notice Management', icon: Megaphone },
  { id: 'calendar', label: 'Academic Calendar Management', icon: CalendarRange },
  { id: 'complaints', label: 'Complaint Management', icon: ClipboardList },
  { id: 'library', label: 'Library Management', icon: BookMarked },
];

function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function AdminServicesManager({
  onNotify,
  onDataChanged,
}: {
  onNotify: (msg: string) => void;
  onDataChanged?: () => void;
}) {
  const supabase = getSupabaseClient();
  const { user } = useAuth();
  const onDataChangedRef = useRef(onDataChanged);
  onDataChangedRef.current = onDataChanged;
  const [subTab, setSubTab] = useState<ServiceAdminTab>('notices');
  const [missingTable, setMissingTable] = useState(false);

  // 1. Notices state
  const [notices, setNotices] = useState<NoticeRecord[]>([]);
  const [editingNoticeId, setEditingNoticeId] = useState<string | null>(null);
  const [nTitle, setNTitle] = useState('');
  const [nContent, setNContent] = useState('');
  const [nCat, setNCat] = useState<NoticeCategory>('General');
  const [nDept, setNDept] = useState('All');
  const [nPublishAt, setNPublishAt] = useState('');
  const [nExpires, setNExpires] = useState('');
  const [nPinned, setNPinned] = useState(false);
  const [nPublishNow, setNPublishNow] = useState(true);
  const [nFile, setNFile] = useState<File | null>(null);
  const [savingNotice, setSavingNotice] = useState(false);
  const [busyNoticeId, setBusyNoticeId] = useState<string | null>(null);
  const [noticeFeedback, setNoticeFeedback] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);
  const noticeFileInputRef = useRef<HTMLInputElement | null>(null);

  // 2. Academic Calendar state
  const [calEvents, setCalEvents] = useState<AcademicEventRecord[]>([]);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [cTitle, setCTitle] = useState('');
  const [cDesc, setCDesc] = useState('');
  const [cCat, setCCat] = useState<AcademicEventCategory>('Examination');
  const [cDept, setCDept] = useState('All');
  const [cStart, setCStart] = useState('');
  const [cEnd, setCEnd] = useState('');
  const [cPublishNow, setCPublishNow] = useState(true);
  const [cFile, setCFile] = useState<File | null>(null);

  // 3. Complaints state
  const [complaints, setComplaints] = useState<ComplaintRecord[]>([]);
  const [compStatusFilter, setCompStatusFilter] = useState('All');
  const [compCategoryFilter, setCompCategoryFilter] = useState('All');
  const [compResponse, setCompResponse] = useState<Record<string, string>>({});
  const [compRejectReason, setCompRejectReason] = useState<Record<string, string>>({});
  const [internalNotes, setInternalNotes] = useState<
    Record<string, Array<{ id: string; note: string; created_at: string }>>
  >({});
  const [newInternalNote, setNewInternalNote] = useState<Record<string, string>>({});

  // 4. Library state
  const [books, setBooks] = useState<LibraryBookRecord[]>([]);
  const [editingBookId, setEditingBookId] = useState<string | null>(null);
  const [bTitle, setBTitle] = useState('');
  const [bAuthor, setBAuthor] = useState('');
  const [bIsbn, setBIsbn] = useState('');
  const [bSubj, setBSubj] = useState('');
  const [bCat, setBCat] = useState('General');
  const [bTotal, setBTotal] = useState('1');
  const [bAvail, setBAvail] = useState('1');
  const [bStatus, setBStatus] = useState<LibraryAvailabilityStatus>('Available');
  const [bShelf, setBShelf] = useState('');
  const [libInfo, setLibInfo] = useState<LibraryInfoRecord>({
    id: 1,
    timings: '',
    rules: '',
    borrowing_guidelines: '',
    resources: '',
    announcement: '',
    guideline_path: null,
    guideline_name: null,
  });
  const [libPdf, setLibPdf] = useState<File | null>(null);

  const loadAll = useCallback(async (notifyParent = false) => {
    if (!supabase || !user) return;
    const [nR, calR, compR, bookR, infoR] = await Promise.all([
      supabase.from('notices').select('*').order('created_at', { ascending: false }),
      supabase.from('academic_events').select('*').order('start_at', { ascending: true }),
      supabase.from('complaints').select('*').order('created_at', { ascending: false }),
      supabase.from('library_books').select('*').order('title', { ascending: true }),
      supabase.from('library_info').select('*').eq('id', 1).maybeSingle(),
    ]);
    if (isTableMissingError(nR.error)) {
      setMissingTable(true);
      return;
    }
    setMissingTable(false);
    const compList = (compR.data ?? []) as ComplaintRecord[];
    setNotices((nR.data ?? []) as NoticeRecord[]);
    setCalEvents((calR.data ?? []) as AcademicEventRecord[]);
    setComplaints(compList);
    setBooks((bookR.data ?? []) as LibraryBookRecord[]);
    if (infoR.data) {
      const raw = infoR.data as LibraryInfoRecord;
      setLibInfo({
        id: 1,
        timings: raw.timings ?? '',
        rules: raw.rules ?? '',
        borrowing_guidelines: raw.borrowing_guidelines ?? '',
        resources: raw.resources ?? '',
        announcement: raw.announcement ?? '',
        guideline_path: raw.guideline_path ?? null,
        guideline_name: raw.guideline_name ?? null,
      });
    }

    if (compList.length > 0) {
      const { data: noteRows } = await supabase
        .from('complaint_admin_notes')
        .select('id, complaint_id, note, created_at')
        .order('created_at', { ascending: false });
      if (noteRows) {
        const grouped: Record<string, Array<{ id: string; note: string; created_at: string }>> = {};
        for (const row of noteRows as Array<{
          id: string;
          complaint_id: string;
          note: string;
          created_at: string;
        }>) {
          grouped[row.complaint_id] = [...(grouped[row.complaint_id] ?? []), row];
        }
        setInternalNotes(grouped);
      }
    }
    if (notifyParent) onDataChangedRef.current?.();
  }, [supabase, user]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  // --- Summary counts ---
  const summary = useMemo(() => {
    const now = Date.now();
    return {
      publishedNotices: notices.filter((n) => n.status === 'published').length,
      upcomingEvents: calEvents.filter((e) => e.status === 'published' && Date.parse(e.end_at) >= now).length,
      pendingComplaints: complaints.filter((c) => ['Submitted', 'Under Review', 'In Progress'].includes(c.status)).length,
      totalBooks: books.length,
    };
  }, [notices, calEvents, complaints, books]);

  // --- 1. Notice Handlers ---
  const setNoticeStatus = (kind: 'success' | 'error', text: string) => {
    setNoticeFeedback({ kind, text });
    onNotify(text);
  };

  const resetNoticeForm = () => {
    setEditingNoticeId(null);
    setNTitle('');
    setNContent('');
    setNCat('General');
    setNDept('All');
    setNPublishAt('');
    setNExpires('');
    setNPinned(false);
    setNPublishNow(true);
    setNFile(null);
    if (noticeFileInputRef.current) noticeFileInputRef.current.value = '';
  };

  const saveNotice = async (e: FormEvent) => {
    e.preventDefault();
    if (savingNotice) return;
    if (!supabase) {
      return setNoticeStatus('error', 'Supabase client is not configured.');
    }
    if (!user) {
      return setNoticeStatus('error', 'Your session has expired. Please sign in as Admin.');
    }

    const validationError = validateNoticeFields({
      title: nTitle,
      content: nContent,
      publishAt: nPublishAt || null,
      expiresAt: nExpires || null,
    });
    if (validationError) {
      return setNoticeStatus('error', validationError);
    }

    setSavingNotice(true);
    setNoticeFeedback(null);
    try {
      const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
      if (sessionErr || !sessionData.session) {
        return setNoticeStatus('error', 'Your session has expired. Please sign in again as Admin.');
      }

      let attachmentPath: string | undefined;
      let attachmentName: string | undefined;
      if (nFile) {
        const up = await uploadServiceAttachment({
          bucket: 'service-public-assets',
          ownerId: user.id,
          folder: 'notices',
          file: nFile,
          allowedExtensions: ['pdf', 'jpg', 'jpeg', 'png', 'webp'],
        });
        if ('error' in up) return setNoticeStatus('error', up.error);
        attachmentPath = up.path;
        attachmentName = up.name;
      }

      const targetStatus = nPublishNow ? 'published' : 'draft';
      const nowIso = new Date().toISOString();
      const publishIso = nPublishAt ? new Date(nPublishAt).toISOString() : nowIso;
      const expiresIso = nExpires ? new Date(nExpires).toISOString() : null;

      const payload: Record<string, unknown> = {
        title: nTitle.trim(),
        content: nContent.trim(),
        category: nCat,
        department_target: nDept.trim() || 'All',
        is_pinned: nPinned,
        status: targetStatus,
        publish_at: publishIso,
        expires_at: expiresIso,
      };
      if (attachmentPath) {
        payload.attachment_path = attachmentPath;
        payload.attachment_name = attachmentName;
      }

      const { data: savedRow, error } = editingNoticeId
        ? await supabase
            .from('notices')
            .update(payload)
            .eq('id', editingNoticeId)
            .select('*')
            .maybeSingle()
        : await supabase
            .from('notices')
            .insert({ ...payload, created_by: user.id })
            .select('*')
            .maybeSingle();

      if (error) {
        return setNoticeStatus('error', formatServiceError(error, 'Could not save notice.'));
      }
      if (!savedRow) {
        return setNoticeStatus(
          'error',
          'No notice record was saved. Confirm your account has Admin privileges and try again.',
        );
      }

      const expiredWarning =
        targetStatus === 'published' && expiresIso && Date.parse(expiresIso) <= Date.now()
          ? ' Note: Its expiry date is already in the past, so students will not see it until you extend it.'
          : '';
      setNoticeStatus(
        'success',
        editingNoticeId
          ? `Notice updated${targetStatus === 'published' ? ' and published' : ''}.${expiredWarning}`
          : targetStatus === 'published'
            ? `Notice published successfully and is now visible to students.${expiredWarning}`
            : 'Notice saved as draft (hidden from students until published).',
      );
      resetNoticeForm();
      await loadAll(true);
    } catch (err) {
      setNoticeStatus('error', formatServiceError(err, 'Unexpected error while saving notice.'));
    } finally {
      setSavingNotice(false);
    }
  };

  const toggleNoticePublish = async (n: NoticeRecord) => {
    if (busyNoticeId) return;
    if (!supabase || !user) {
      return setNoticeStatus('error', 'Your session has expired. Please sign in as Admin.');
    }

    const nextStatus = n.status === 'published' ? 'unpublished' : 'published';
    if (nextStatus === 'published') {
      const err = validateNoticeFields({ title: n.title, content: n.content });
      if (err) return setNoticeStatus('error', err);
    }

    setBusyNoticeId(n.id);
    setNoticeFeedback(null);
    try {
      const { data: sessionData, error: sessionErr } = await supabase.auth.getSession();
      if (sessionErr || !sessionData.session) {
        return setNoticeStatus('error', 'Your session has expired. Please sign in again as Admin.');
      }

      const patch: Record<string, unknown> = { status: nextStatus };
      if (nextStatus === 'published') {
        // Ensure publication timestamp reflects the actual publish action if missing or scheduled in future
        if (!n.publish_at || Date.parse(n.publish_at) > Date.now()) {
          patch.publish_at = new Date().toISOString();
        }
      }

      const { data: updated, error } = await supabase
        .from('notices')
        .update(patch)
        .eq('id', n.id)
        .select('*')
        .maybeSingle();

      if (error) {
        return setNoticeStatus('error', formatServiceError(error, 'Could not update notice status.'));
      }
      if (!updated) {
        return setNoticeStatus(
          'error',
          'Notice could not be updated. Confirm you are signed in as an Admin.',
        );
      }

      const expiredWarning =
        nextStatus === 'published' && n.expires_at && Date.parse(n.expires_at) <= Date.now()
          ? ' Note: This notice has an expired date — edit it to make it visible to students.'
          : '';
      setNoticeStatus(
        'success',
        nextStatus === 'published'
          ? `Notice "${n.title}" published successfully.${expiredWarning}`
          : `Notice "${n.title}" unpublished and hidden from students.`,
      );
      await loadAll(true);
    } catch (err) {
      setNoticeStatus('error', formatServiceError(err, 'Network error while updating notice.'));
    } finally {
      setBusyNoticeId(null);
    }
  };

  const toggleNoticePin = async (n: NoticeRecord) => {
    if (busyNoticeId || !supabase) return;
    setBusyNoticeId(n.id);
    try {
      const { data: updated, error } = await supabase
        .from('notices')
        .update({ is_pinned: !n.is_pinned })
        .eq('id', n.id)
        .select('id, is_pinned')
        .maybeSingle();
      if (error) return setNoticeStatus('error', formatServiceError(error, 'Could not update pin state.'));
      if (!updated) return setNoticeStatus('error', 'Permission denied while updating notice.');
      setNoticeStatus('success', updated.is_pinned ? 'Notice pinned to top.' : 'Notice unpinned.');
      await loadAll();
    } catch (err) {
      setNoticeStatus('error', formatServiceError(err, 'Network error while updating pin state.'));
    } finally {
      setBusyNoticeId(null);
    }
  };

  const deleteNotice = async (n: NoticeRecord) => {
    if (busyNoticeId || !supabase) return;
    if (!window.confirm(`Delete "${n.title}" permanently?`)) return;
    setBusyNoticeId(n.id);
    try {
      const { error } = await supabase.from('notices').delete().eq('id', n.id);
      if (error) return setNoticeStatus('error', formatServiceError(error, 'Could not delete notice.'));
      if (editingNoticeId === n.id) resetNoticeForm();
      setNoticeStatus('success', 'Notice deleted.');
      await loadAll(true);
    } catch (err) {
      setNoticeStatus('error', formatServiceError(err, 'Network error while deleting notice.'));
    } finally {
      setBusyNoticeId(null);
    }
  };

  const startEditNotice = (n: NoticeRecord) => {
    setEditingNoticeId(n.id);
    setNTitle(n.title);
    setNContent(n.content);
    setNCat(n.category);
    setNDept(n.department_target);
    setNPublishAt(toDatetimeLocalValue(n.publish_at));
    setNExpires(toDatetimeLocalValue(n.expires_at));
    setNPinned(n.is_pinned);
    setNPublishNow(n.status === 'published');
    setNFile(null);
  };

  // --- 2. Academic Calendar Handlers ---
  const resetCalendarForm = () => {
    setEditingEventId(null);
    setCTitle('');
    setCDesc('');
    setCCat('Examination');
    setCDept('All');
    setCStart('');
    setCEnd('');
    setCPublishNow(true);
    setCFile(null);
  };

  const saveCalendarEvent = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !user) return;
    if (Date.parse(cEnd) < Date.parse(cStart)) {
      return onNotify('End date cannot be earlier than start date.');
    }
    const overlap = calEvents.find(
      (ev) =>
        ev.id !== editingEventId &&
        ev.category === cCat &&
        ev.department === (cDept.trim() || 'All') &&
        hasDateOverlap(cStart, cEnd, ev.start_at, ev.end_at),
    );
    if (overlap && !window.confirm(`Date overlaps with "${overlap.title}". Save anyway?`)) {
      return;
    }

    let attachmentPath: string | undefined;
    let attachmentName: string | undefined;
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

    const payload: Record<string, unknown> = {
      title: cTitle.trim(),
      description: cDesc.trim(),
      category: cCat,
      department: cDept.trim() || 'All',
      start_at: new Date(cStart).toISOString(),
      end_at: new Date(cEnd).toISOString(),
      status: cPublishNow ? 'published' : 'draft',
    };
    if (attachmentPath) {
      payload.attachment_path = attachmentPath;
      payload.attachment_name = attachmentName;
    }

    const { error } = editingEventId
      ? await supabase.from('academic_events').update(payload).eq('id', editingEventId)
      : await supabase.from('academic_events').insert({ ...payload, created_by: user.id });

    if (error) return onNotify(error.message);
    onNotify(editingEventId ? 'Academic event updated.' : cPublishNow ? 'Academic event published.' : 'Academic event saved as draft.');
    resetCalendarForm();
    await loadAll(true);
  };

  const startEditEvent = (ev: AcademicEventRecord) => {
    setEditingEventId(ev.id);
    setCTitle(ev.title);
    setCDesc(ev.description);
    setCCat(ev.category);
    setCDept(ev.department);
    setCStart(toDatetimeLocalValue(ev.start_at));
    setCEnd(toDatetimeLocalValue(ev.end_at));
    setCPublishNow(ev.status === 'published');
    setCFile(null);
  };

  // --- 3. Complaint Handlers ---
  const updateComplaint = async (c: ComplaintRecord, status: ComplaintStatus) => {
    if (!supabase) return;
    const responseText = (compResponse[c.id] ?? c.admin_response ?? '').trim();
    const rejectText = (compRejectReason[c.id] ?? c.rejection_reason ?? '').trim();
    if (status === 'Rejected' && !rejectText) {
      const promptReason = window.prompt('Enter rejection explanation for the student:', '');
      if (!promptReason?.trim()) {
        return onNotify('Please provide an explanation when rejecting a complaint.');
      }
      const { data: updated, error } = await supabase
        .from('complaints')
        .update({
          status,
          rejection_reason: promptReason.trim(),
          ...(responseText ? { admin_response: responseText } : {}),
        })
        .eq('id', c.id)
        .select('id')
        .maybeSingle();
      if (error) return onNotify(formatServiceError(error, 'Could not reject complaint.'));
      if (!updated) return onNotify('Complaint could not be updated. Confirm Admin permissions.');
      onNotify('Complaint marked Rejected with explanation.');
      await loadAll(true);
      return;
    }

    const patch: Record<string, unknown> = { status };
    if (responseText) patch.admin_response = responseText;
    patch.rejection_reason = status === 'Rejected' ? rejectText : null;
    const { data: updated, error } = await supabase
      .from('complaints')
      .update(patch)
      .eq('id', c.id)
      .select('id')
      .maybeSingle();
    if (error) return onNotify(formatServiceError(error, 'Could not update complaint.'));
    if (!updated) return onNotify('Complaint could not be updated. Confirm Admin permissions.');
    onNotify(`Complaint updated to "${status}".`);
    await loadAll(true);
  };

  const addInternalNote = async (complaintId: string) => {
    const note = (newInternalNote[complaintId] ?? '').trim();
    if (!supabase || !user || !note) return;
    const { error } = await supabase
      .from('complaint_admin_notes')
      .insert({ complaint_id: complaintId, author_id: user.id, note });
    if (error) return onNotify(error.message);
    setNewInternalNote((p) => ({ ...p, [complaintId]: '' }));
    onNotify('Internal staff note saved (hidden from student).');
    await loadAll();
  };

  const filteredComplaints = useMemo(
    () =>
      complaints.filter(
        (c) =>
          (compStatusFilter === 'All' || c.status === compStatusFilter) &&
          (compCategoryFilter === 'All' || c.category === compCategoryFilter),
      ),
    [complaints, compStatusFilter, compCategoryFilter],
  );

  // --- 4. Library Handlers ---
  const resetBookForm = () => {
    setEditingBookId(null);
    setBTitle('');
    setBAuthor('');
    setBIsbn('');
    setBSubj('');
    setBCat('General');
    setBTotal('1');
    setBAvail('1');
    setBStatus('Available');
    setBShelf('');
  };

  const saveBook = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    const total = Math.max(0, Number.parseInt(bTotal, 10) || 0);
    const avail = Math.min(total, Math.max(0, Number.parseInt(bAvail, 10) || 0));
    const derivedStatus = avail <= 0 && bStatus === 'Available' ? 'Unavailable' : bStatus;

    const payload = {
      title: bTitle.trim(),
      author: bAuthor.trim(),
      isbn: bIsbn.trim(),
      subject: bSubj.trim(),
      category: bCat.trim() || 'General',
      total_copies: total,
      available_copies: avail,
      availability_status: derivedStatus,
      shelf_location: bShelf.trim(),
    };

    const { error } = editingBookId
      ? await supabase.from('library_books').update(payload).eq('id', editingBookId)
      : await supabase.from('library_books').insert(payload);

    if (error) return onNotify(error.message);
    onNotify(editingBookId ? 'Book record updated.' : 'Book added to library catalogue.');
    resetBookForm();
    await loadAll(true);
  };

  const startEditBook = (b: LibraryBookRecord) => {
    setEditingBookId(b.id);
    setBTitle(b.title);
    setBAuthor(b.author);
    setBIsbn(b.isbn);
    setBSubj(b.subject);
    setBCat(b.category);
    setBTotal(String(b.total_copies));
    setBAvail(String(b.available_copies));
    setBStatus(deriveLibraryAvailabilityStatus(b.available_copies, b.availability_status));
    setBShelf(b.shelf_location);
  };

  const saveLibraryInfo = async () => {
    if (!supabase || !user) return;
    let guidelinePath = libInfo.guideline_path;
    let guidelineName = libInfo.guideline_name;
    if (libPdf) {
      const up = await uploadServiceAttachment({
        bucket: 'service-public-assets',
        ownerId: user.id,
        folder: 'library',
        file: libPdf,
        allowedExtensions: ['pdf'],
      });
      if ('error' in up) return onNotify(up.error);
      guidelinePath = up.path;
      guidelineName = up.name;
    }

    const { error } = await supabase.from('library_info').upsert({
      id: 1,
      timings: libInfo.timings.trim(),
      rules: libInfo.rules.trim(),
      borrowing_guidelines: (libInfo.borrowing_guidelines ?? '').trim(),
      resources: (libInfo.resources ?? '').trim(),
      announcement: libInfo.announcement.trim(),
      guideline_path: guidelinePath,
      guideline_name: guidelineName,
    });
    if (error) return onNotify(error.message);
    setLibPdf(null);
    onNotify('Library information saved.');
    await loadAll();
  };

  return (
    <div className="space-y-4">
      {missingTable && <MissingMigrationBanner />}

      {/* 4 Active College Services KPI Summary */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        {[
          { label: 'Published Notices', value: summary.publishedNotices },
          { label: 'Upcoming Events', value: summary.upcomingEvents },
          { label: 'Pending Complaints', value: summary.pendingComplaints },
          { label: 'Library Books', value: summary.totalBooks },
        ].map((kpi) => (
          <div key={kpi.label} className="rounded-xl border border-border bg-surface p-3">
            <p className="text-[11px] text-ink-subtle">{kpi.label}</p>
            <p className="mt-1 text-lg font-semibold text-ink">{kpi.value}</p>
          </div>
        ))}
      </div>

      {/* 4 Management Tabs */}
      <div className="flex gap-1 overflow-x-auto rounded-xl border border-border bg-surface-elevated p-1">
        {SERVICE_TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setSubTab(id)}
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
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
        <div className="space-y-3">
          {noticeFeedback && (
            <div
              role={noticeFeedback.kind === 'error' ? 'alert' : 'status'}
              className={`flex items-start justify-between gap-2 rounded-xl border px-3.5 py-2.5 text-xs ${
                noticeFeedback.kind === 'success'
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
              }`}
            >
              <span className="flex items-start gap-2">
                {noticeFeedback.kind === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{noticeFeedback.text}</span>
              </span>
              <button
                type="button"
                onClick={() => setNoticeFeedback(null)}
                className="shrink-0 font-medium opacity-80 hover:opacity-100"
              >
                Dismiss
              </button>
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-5">
            <form onSubmit={(e) => void saveNotice(e)} className="space-y-2.5 rounded-2xl border border-border bg-surface p-4 lg:col-span-2">
              <h3 className="text-sm font-semibold text-ink">
                {editingNoticeId ? 'Edit Notice' : 'Create Notice'}
              </h3>
              <input required value={nTitle} onChange={(e) => setNTitle(e.target.value)} placeholder="Notice title" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
              <textarea required rows={3} value={nContent} onChange={(e) => setNContent(e.target.value)} placeholder="Notice description..." className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
              <div className="grid grid-cols-2 gap-2">
                <select value={nCat} onChange={(e) => setNCat(e.target.value as NoticeCategory)} aria-label="Notice category" className="rounded-xl border border-border bg-surface-elevated px-2.5 py-2 text-xs text-ink">
                  {NOTICE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input value={nDept} onChange={(e) => setNDept(e.target.value)} placeholder="Department (All)" className="rounded-xl border border-border bg-surface-elevated px-2.5 py-2 text-xs text-ink" />
              </div>
              <label className="block text-[10px] text-ink-subtle">Publication Date (optional, defaults to now)</label>
              <input type="datetime-local" value={nPublishAt} onChange={(e) => setNPublishAt(e.target.value)} className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
              <label className="block text-[10px] text-ink-subtle">Expiry Date (optional)</label>
              <input type="datetime-local" value={nExpires} onChange={(e) => setNExpires(e.target.value)} className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
              <div className="flex flex-wrap gap-4 text-xs text-ink-muted">
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={nPinned} onChange={(e) => setNPinned(e.target.checked)} />
                  Pin notice
                </label>
                <label className="flex items-center gap-1.5">
                  <input type="checkbox" checked={nPublishNow} onChange={(e) => setNPublishNow(e.target.checked)} />
                  Publish immediately
                </label>
              </div>
              <label className="block text-[10px] text-ink-subtle">Attach PDF or Image (optional)</label>
              <input ref={noticeFileInputRef} type="file" accept=".pdf,.jpg,.jpeg,.png,.webp" onChange={(e) => setNFile(e.target.files?.[0] ?? null)} className="w-full text-[11px] text-ink-muted" />
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={savingNotice}
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-60"
                >
                  {savingNotice && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                  {savingNotice
                    ? nPublishNow
                      ? 'Publishing...'
                      : 'Saving...'
                    : editingNoticeId
                      ? nPublishNow
                        ? 'Save & Publish'
                        : 'Save Changes'
                      : nPublishNow
                        ? 'Publish Notice'
                        : 'Save Draft'}
                </button>
                {editingNoticeId && (
                  <button type="button" onClick={resetNoticeForm} disabled={savingNotice} className="rounded-xl border border-border px-3 py-2 text-xs text-ink-muted">
                    Cancel
                  </button>
                )}
              </div>
            </form>

            <div className="space-y-2 lg:col-span-3">
              {notices.length === 0 ? <ServiceEmpty message="No notices created yet" /> : notices.map((n) => {
                const isBusy = busyNoticeId === n.id;
                const isPublished = n.status === 'published';
                return (
                  <div key={n.id} className="rounded-2xl border border-border bg-surface p-3.5 text-xs">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="font-semibold text-ink">{n.is_pinned ? '📌 ' : ''}{n.title}</p>
                        <p className="text-ink-subtle">
                          {n.category} · {isPublished ? 'Published' : 'Created'} {new Date(n.publish_at).toLocaleDateString()}
                          {n.expires_at ? ` · Expires ${new Date(n.expires_at).toLocaleDateString()}` : ''}
                        </p>
                      </div>
                      <StatusPill status={n.status} />
                    </div>
                    <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                      <button type="button" disabled={isBusy} onClick={() => startEditNotice(n)} className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] hover:text-ink disabled:opacity-50">
                        <Pencil className="h-3 w-3" aria-hidden="true" />Edit
                      </button>
                      <button type="button" disabled={isBusy} onClick={() => void toggleNoticePin(n)} className="rounded-lg border border-border px-2 py-1 text-[11px] disabled:opacity-50">
                        {n.is_pinned ? 'Unpin' : 'Pin'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void toggleNoticePublish(n)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                          isPublished
                            ? 'border border-amber-500/40 bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 dark:text-amber-300'
                            : 'bg-emerald-600 text-white hover:bg-emerald-700'
                        }`}
                      >
                        {isBusy && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
                        {isPublished ? 'Unpublish' : 'Publish Notice'}
                      </button>
                      {n.attachment_path && (
                        <button
                          type="button"
                          onClick={async () => {
                            const url = await openSignedServiceFile('service-public-assets', n.attachment_path!);
                            if (!url) return setNoticeStatus('error', 'Could not open attachment. Try refreshing.');
                            window.open(url, '_blank', 'noopener,noreferrer');
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] text-accent"
                        >
                          <Download className="h-3 w-3" aria-hidden="true" />Attachment
                        </button>
                      )}
                      <button type="button" disabled={isBusy} onClick={() => void deleteNotice(n)} className="rounded-lg p-1 text-rose-600 hover:bg-rose-500/10 disabled:opacity-50" aria-label={`Delete ${n.title}`}>
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* 2. ACADEMIC CALENDAR MANAGEMENT */}
      {subTab === 'calendar' && (
        <div className="grid gap-4 lg:grid-cols-5">
          <form onSubmit={(e) => void saveCalendarEvent(e)} className="space-y-2.5 rounded-2xl border border-border bg-surface p-4 lg:col-span-2">
            <h3 className="text-sm font-semibold text-ink">
              {editingEventId ? 'Edit Academic Event' : 'Add Academic Event'}
            </h3>
            <input required value={cTitle} onChange={(e) => setCTitle(e.target.value)} placeholder="Event title" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <textarea rows={2} value={cDesc} onChange={(e) => setCDesc(e.target.value)} placeholder="Description" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <div className="grid grid-cols-2 gap-2">
              <select value={cCat} onChange={(e) => setCCat(e.target.value as AcademicEventCategory)} aria-label="Academic event category" className="rounded-xl border border-border bg-surface-elevated px-2.5 py-2 text-xs text-ink">
                {ACADEMIC_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <input value={cDept} onChange={(e) => setCDept(e.target.value)} placeholder="Department (All)" className="rounded-xl border border-border bg-surface-elevated px-2.5 py-2 text-xs text-ink" />
            </div>
            <label className="block text-[10px] text-ink-subtle">Start Date &amp; Time</label>
            <input required type="datetime-local" value={cStart} onChange={(e) => setCStart(e.target.value)} className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <label className="block text-[10px] text-ink-subtle">End Date &amp; Time</label>
            <input required type="datetime-local" value={cEnd} onChange={(e) => setCEnd(e.target.value)} className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
            <label className="flex items-center gap-1.5 text-xs text-ink-muted">
              <input type="checkbox" checked={cPublishNow} onChange={(e) => setCPublishNow(e.target.checked)} />
              Publish event to students
            </label>
            <label className="block text-[10px] text-ink-subtle">Official Academic Calendar PDF (optional)</label>
            <input type="file" accept=".pdf" onChange={(e) => setCFile(e.target.files?.[0] ?? null)} className="w-full text-[11px] text-ink-muted" />
            <div className="flex gap-2">
              <button type="submit" className="flex-1 rounded-xl bg-accent py-2 text-xs font-semibold text-white hover:bg-accent-hover">
                {editingEventId ? 'Save Changes' : cPublishNow ? 'Save & Publish' : 'Save Draft'}
              </button>
              {editingEventId && (
                <button type="button" onClick={resetCalendarForm} className="rounded-xl border border-border px-3 py-2 text-xs text-ink-muted">
                  Cancel
                </button>
              )}
            </div>
          </form>

          <div className="space-y-2 lg:col-span-3">
            {calEvents.length === 0 ? <ServiceEmpty message="No academic events yet" /> : calEvents.map((ev) => (
              <div key={ev.id} className="rounded-2xl border border-border bg-surface p-3.5 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-ink">{ev.title}</p>
                    <p className="text-ink-subtle">
                      {ev.category} · {new Date(ev.start_at).toLocaleDateString()} – {new Date(ev.end_at).toLocaleDateString()}
                    </p>
                  </div>
                  <StatusPill status={ev.status} />
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <button type="button" onClick={() => startEditEvent(ev)} className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px]">
                    <Pencil className="h-3 w-3" aria-hidden="true" />Edit
                  </button>
                  <button type="button" onClick={async () => { const next = ev.status === 'published' ? 'unpublished' : 'published'; const { error } = await supabase!.from('academic_events').update({ status: next }).eq('id', ev.id); if (error) return onNotify(error.message); onNotify(`Event ${next}.`); void loadAll(true); }} className="rounded-lg border border-border px-2 py-1 text-[11px]">
                    {ev.status === 'published' ? 'Unpublish' : 'Publish'}
                  </button>
                  {ev.attachment_path && (
                    <button type="button" onClick={async () => { const url = await openSignedServiceFile('service-public-assets', ev.attachment_path!); if (url) window.open(url, '_blank', 'noopener,noreferrer'); }} className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px] text-accent">
                      <Download className="h-3 w-3" aria-hidden="true" />PDF
                    </button>
                  )}
                  <button type="button" onClick={async () => { if (!window.confirm(`Delete "${ev.title}"?`)) return; const { error } = await supabase!.from('academic_events').delete().eq('id', ev.id); if (error) return onNotify(error.message); onNotify('Academic event deleted.'); void loadAll(true); }} className="rounded-lg p-1 text-rose-600 hover:bg-rose-500/10" aria-label={`Delete ${ev.title}`}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. COMPLAINT MANAGEMENT */}
      {subTab === 'complaints' && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <select value={compCategoryFilter} onChange={(e) => setCompCategoryFilter(e.target.value)} aria-label="Filter complaints by category" className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs text-ink">
              <option value="All">All categories</option>
              {COMPLAINT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <select value={compStatusFilter} onChange={(e) => setCompStatusFilter(e.target.value)} aria-label="Filter complaints by status" className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs text-ink">
              <option value="All">All statuses</option>
              {COMPLAINT_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>

          {filteredComplaints.length === 0 ? (
            <ServiceEmpty message="No complaints match these filters" />
          ) : (
            filteredComplaints.map((c) => (
              <div key={c.id} className="space-y-2.5 rounded-2xl border border-border bg-surface p-4 text-xs">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-ink">{c.title}</p>
                    <p className="text-ink-subtle">
                      {c.category} · Submitted {new Date(c.created_at).toLocaleString()}
                    </p>
                  </div>
                  <StatusPill status={c.status} />
                </div>

                <p className="whitespace-pre-wrap text-ink-muted">{c.description}</p>

                {c.student_followup && (
                  <div className="rounded-xl border border-border bg-surface-elevated p-2.5">
                    <p className="text-[10px] font-semibold uppercase text-ink-subtle">Student Follow-up</p>
                    <p className="mt-1 whitespace-pre-wrap text-ink-muted">{c.student_followup}</p>
                  </div>
                )}

                {c.attachment_path && (
                  <button
                    type="button"
                    onClick={async () => {
                      const url = await openSignedServiceFile('service-private-docs', c.attachment_path!);
                      if (url) window.open(url, '_blank', 'noopener,noreferrer');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-border px-2.5 py-1 text-[11px] font-medium text-accent hover:bg-surface-elevated"
                  >
                    <Download className="h-3 w-3" aria-hidden="true" />
                    View supporting attachment ({c.attachment_name ?? 'file'})
                  </button>
                )}

                <div className="grid gap-2 sm:grid-cols-2">
                  <input
                    value={compResponse[c.id] ?? c.admin_response ?? ''}
                    onChange={(e) => setCompResponse((p) => ({ ...p, [c.id]: e.target.value }))}
                    placeholder="Admin response visible to student..."
                    className="rounded-lg border border-border bg-surface-elevated px-2.5 py-1.5 text-xs text-ink"
                  />
                  <input
                    value={compRejectReason[c.id] ?? c.rejection_reason ?? ''}
                    onChange={(e) => setCompRejectReason((p) => ({ ...p, [c.id]: e.target.value }))}
                    placeholder="Rejection explanation (required if rejecting)..."
                    className="rounded-lg border border-border bg-surface-elevated px-2.5 py-1.5 text-xs text-ink"
                  />
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {COMPLAINT_STATUSES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => void updateComplaint(c, st)}
                      className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                        c.status === st
                          ? 'border-accent bg-accent-soft text-accent'
                          : 'border-border hover:border-accent/40 hover:text-accent'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>

                {/* Isolated admin-only internal notes */}
                <div className="space-y-1.5 rounded-xl border border-amber-500/30 bg-amber-500/5 p-2.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-800 dark:text-amber-200">
                    Internal Admin Notes (hidden from student)
                  </p>
                  {(internalNotes[c.id] ?? []).map((n) => (
                    <p key={n.id} className="text-[11px] text-ink-muted">• {n.note}</p>
                  ))}
                  <div className="flex gap-1.5">
                    <input
                      value={newInternalNote[c.id] ?? ''}
                      onChange={(e) => setNewInternalNote((p) => ({ ...p, [c.id]: e.target.value }))}
                      placeholder="Add internal note..."
                      className="flex-1 rounded-lg border border-border bg-surface px-2 py-1 text-[11px] text-ink"
                    />
                    <button type="button" onClick={() => void addInternalNote(c.id)} className="rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-semibold text-white">
                      Save
                    </button>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 4. LIBRARY MANAGEMENT */}
      {subTab === 'library' && (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <form onSubmit={(e) => void saveBook(e)} className="space-y-2.5 rounded-2xl border border-border bg-surface p-4">
              <h3 className="text-sm font-semibold text-ink">
                {editingBookId ? 'Edit Book Record' : 'Add Library Book'}
              </h3>
              <input required value={bTitle} onChange={(e) => setBTitle(e.target.value)} placeholder="Book title" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
              <input required value={bAuthor} onChange={(e) => setBAuthor(e.target.value)} placeholder="Author" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
              <div className="grid grid-cols-2 gap-2">
                <input value={bIsbn} onChange={(e) => setBIsbn(e.target.value)} placeholder="ISBN" className="rounded-xl border border-border bg-surface-elevated px-2.5 py-2 text-xs text-ink" />
                <input value={bSubj} onChange={(e) => setBSubj(e.target.value)} placeholder="Subject" className="rounded-xl border border-border bg-surface-elevated px-2.5 py-2 text-xs text-ink" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input value={bCat} onChange={(e) => setBCat(e.target.value)} placeholder="Category (e.g., BCA)" className="rounded-xl border border-border bg-surface-elevated px-2.5 py-2 text-xs text-ink" />
                <input value={bShelf} onChange={(e) => setBShelf(e.target.value)} placeholder="Shelf location (optional)" className="rounded-xl border border-border bg-surface-elevated px-2.5 py-2 text-xs text-ink" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="block text-[10px] text-ink-subtle">Total</label>
                  <input type="number" min={0} value={bTotal} onChange={(e) => setBTotal(e.target.value)} className="w-full rounded-xl border border-border bg-surface-elevated px-2.5 py-2 text-xs text-ink" />
                </div>
                <div>
                  <label className="block text-[10px] text-ink-subtle">Available</label>
                  <input type="number" min={0} value={bAvail} onChange={(e) => setBAvail(e.target.value)} className="w-full rounded-xl border border-border bg-surface-elevated px-2.5 py-2 text-xs text-ink" />
                </div>
                <div>
                  <label className="block text-[10px] text-ink-subtle">Status</label>
                  <select value={bStatus} onChange={(e) => setBStatus(e.target.value as LibraryAvailabilityStatus)} className="w-full rounded-xl border border-border bg-surface-elevated px-2 py-2 text-xs text-ink">
                    {LIBRARY_AVAILABILITY_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
              </div>
              <div className="flex gap-2">
                <button type="submit" className="flex-1 rounded-xl bg-accent py-2 text-xs font-semibold text-white hover:bg-accent-hover">
                  {editingBookId ? 'Save Book Changes' : 'Add Book'}
                </button>
                {editingBookId && (
                  <button type="button" onClick={resetBookForm} className="rounded-xl border border-border px-3 py-2 text-xs text-ink-muted">
                    Cancel
                  </button>
                )}
              </div>
            </form>

            <div className="space-y-2.5 rounded-2xl border border-border bg-surface p-4">
              <h3 className="text-sm font-semibold text-ink">Library Information &amp; Guidelines</h3>
              <textarea rows={2} value={libInfo.timings} onChange={(e) => setLibInfo((p) => ({ ...p, timings: e.target.value }))} placeholder="Opening hours..." className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
              <textarea rows={2} value={libInfo.rules} onChange={(e) => setLibInfo((p) => ({ ...p, rules: e.target.value }))} placeholder="Library rules..." className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
              <textarea rows={2} value={libInfo.borrowing_guidelines ?? ''} onChange={(e) => setLibInfo((p) => ({ ...p, borrowing_guidelines: e.target.value }))} placeholder="Borrowing guidelines..." className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
              <textarea rows={2} value={libInfo.resources ?? ''} onChange={(e) => setLibInfo((p) => ({ ...p, resources: e.target.value }))} placeholder="Available library resources..." className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
              <input value={libInfo.announcement} onChange={(e) => setLibInfo((p) => ({ ...p, announcement: e.target.value }))} placeholder="Library announcement (optional)" className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-xs text-ink" />
              <label className="block text-[10px] text-ink-subtle">Upload Library Guidelines PDF (optional)</label>
              <input type="file" accept=".pdf" onChange={(e) => setLibPdf(e.target.files?.[0] ?? null)} className="w-full text-[11px] text-ink-muted" />
              {libInfo.guideline_path && (
                <p className="text-[11px] text-ink-subtle">Current PDF: {libInfo.guideline_name ?? 'guidelines.pdf'}</p>
              )}
              <button type="button" onClick={() => void saveLibraryInfo()} className="w-full rounded-xl bg-accent py-2 text-xs font-semibold text-white hover:bg-accent-hover">
                Save Library Information
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-ink">Library Catalogue ({books.length})</h4>
            {books.length === 0 ? (
              <ServiceEmpty message="No books in catalogue yet" />
            ) : (
              books.map((b) => (
                <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-3 text-xs">
                  <div>
                    <p className="font-semibold text-ink">{b.title}</p>
                    <p className="text-ink-subtle">
                      {b.author} · {b.subject || b.category}
                      {b.isbn ? ` · ISBN: ${b.isbn}` : ''} · {b.available_copies}/{b.total_copies} available
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusPill status={deriveLibraryAvailabilityStatus(b.available_copies, b.availability_status)} />
                    <button type="button" onClick={() => startEditBook(b)} className="inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-[11px]">
                      <Pencil className="h-3 w-3" aria-hidden="true" />Edit
                    </button>
                    <button type="button" onClick={async () => { if (!window.confirm(`Remove "${b.title}" from the catalogue?`)) return; const { error } = await supabase!.from('library_books').delete().eq('id', b.id); if (error) return onNotify(error.message); onNotify('Book removed.'); void loadAll(true); }} className="rounded-lg p-1 text-rose-600 hover:bg-rose-500/10" aria-label={`Remove ${b.title}`}>
                      <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
