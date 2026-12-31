import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Download, FileBadge2, Loader2, Upload } from 'lucide-react';
import { useAuth } from '../../hooks/authContext';
import { getSupabaseClient } from '../../lib/supabaseClient';
import { CERTIFICATE_TYPES } from '../../lib/serviceHelpers';
import type {
  CertificateHistoryRecord,
  CertificateRequestRecord,
  CertificateType,
} from '../../types/collegeServices';
import {
  isTableMissingError,
  MissingMigrationBanner,
  openSignedServiceFile,
  ServiceEmpty,
  ServiceLoading,
  ServiceShell,
  StatusPill,
  uploadServiceAttachment,
  type ServiceViewNavProps,
} from './ServiceShared';

export function CertificateRequestsView(props: ServiceViewNavProps) {
  const supabase = getSupabaseClient();
  const { user, profile } = useAuth();
  const [requests, setRequests] = useState<CertificateRequestRecord[]>([]);
  const [historyMap, setHistoryMap] = useState<Record<string, CertificateHistoryRecord[]>>({});
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [missingTable, setMissingTable] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  const [studentName, setStudentName] = useState(profile?.full_name ?? '');
  const [studentIdNumber, setStudentIdNumber] = useState('');
  const [department, setDepartment] = useState(profile?.department ?? '');
  const [courseSemester, setCourseSemester] = useState(profile?.year ?? '');
  const [certType, setCertType] = useState<CertificateType>('Bonafide Certificate');
  const [purpose, setPurpose] = useState('');
  const [additionalInfo, setAdditionalInfo] = useState('');
  const [supportFile, setSupportFile] = useState<File | null>(null);

  useEffect(() => {
    if (profile?.full_name && !studentName) setStudentName(profile.full_name);
    if (profile?.department && !department) setDepartment(profile.department);
    if (profile?.year && !courseSemester) setCourseSemester(profile.year);
  }, [profile, studentName, department, courseSemester]);

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true);
    setMissingTable(false);
    try {
      const { data, error } = await supabase
        .from('certificate_requests')
        .select('*')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false });
      if (isTableMissingError(error)) {
        setMissingTable(true);
        return;
      }
      if (data) {
        const rows = data as CertificateRequestRecord[];
        setRequests(rows);
        if (rows.length > 0) {
          const { data: hRows } = await supabase
            .from('certificate_request_history')
            .select('*')
            .in('request_id', rows.map((r) => r.id))
            .order('created_at', { ascending: false });
          if (hRows) {
            const grouped: Record<string, CertificateHistoryRecord[]> = {};
            for (const h of hRows as CertificateHistoryRecord[]) {
              grouped[h.request_id] = [...(grouped[h.request_id] ?? []), h];
            }
            setHistoryMap(grouped);
          }
        }
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !user) return;
    setSubmitting(true);
    setNotice(null);
    try {
      let docPath: string | null = null;
      let docName: string | null = null;
      if (supportFile) {
        const up = await uploadServiceAttachment({
          bucket: 'service-private-docs',
          ownerId: user.id,
          folder: 'certificates',
          file: supportFile,
        });
        if ('error' in up) {
          setNotice({ kind: 'error', text: up.error });
          return;
        }
        docPath = up.path;
        docName = up.name;
      }

      const { error } = await supabase.from('certificate_requests').insert({
        user_id: user.id,
        student_name: studentName.trim(),
        student_id_number: studentIdNumber.trim(),
        department: department.trim(),
        course_semester: courseSemester.trim(),
        certificate_type: certType,
        purpose: purpose.trim(),
        additional_info: additionalInfo.trim(),
        supporting_doc_path: docPath,
        supporting_doc_name: docName,
        status: 'Submitted',
      });

      if (error) {
        setNotice({ kind: 'error', text: error.message });
        return;
      }

      setPurpose('');
      setAdditionalInfo('');
      setSupportFile(null);
      setNotice({ kind: 'success', text: 'Certificate request submitted successfully.' });
      await load();
    } finally {
      setSubmitting(false);
    }
  };

  const downloadPrivate = async (path: string) => {
    const url = await openSignedServiceFile('service-private-docs', path);
    if (!url) {
      setNotice({ kind: 'error', text: 'Could not open file. Access is restricted.' });
      return;
    }
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  return (
    <ServiceShell
      title="Certificate Requests"
      subtitle="Apply for bonafide, study, transfer, and official certificates"
      icon={FileBadge2}
      loading={loading}
      onRefresh={() => void load()}
      notice={notice}
      onDismissNotice={() => setNotice(null)}
      {...props}
    >
      <div className="space-y-6">
        {missingTable && <MissingMigrationBanner />}

        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="space-y-4 rounded-2xl border border-border bg-surface-elevated p-5"
        >
          <h2 className="text-sm font-semibold text-ink">New Certificate Application</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">Student Name</label>
              <input
                required
                value={studentName}
                onChange={(e) => setStudentName(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">Student ID / Register No.</label>
              <input
                required
                value={studentIdNumber}
                onChange={(e) => setStudentIdNumber(e.target.value)}
                placeholder="e.g., U15AB23S0001"
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">Department</label>
              <input
                required
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                placeholder="e.g., Computer Applications (BCA)"
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-muted">Course &amp; Semester</label>
              <input
                required
                value={courseSemester}
                onChange={(e) => setCourseSemester(e.target.value)}
                placeholder="e.g., BCA 3rd Semester"
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-ink-muted">Certificate Type</label>
              <select
                value={certType}
                onChange={(e) => setCertType(e.target.value as CertificateType)}
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
              >
                {CERTIFICATE_TYPES.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-ink-muted">Purpose</label>
              <textarea
                required
                rows={2}
                value={purpose}
                onChange={(e) => setPurpose(e.target.value)}
                placeholder="State why this certificate is required (e.g., scholarship, passport, bank loan)"
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-medium text-ink-muted">Additional Information (optional)</label>
              <input
                value={additionalInfo}
                onChange={(e) => setAdditionalInfo(e.target.value)}
                className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm text-ink"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-ink-muted">
                <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                Supporting Document (optional — PDF/JPG/PNG, max 10 MB, stored privately)
              </label>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={(e) => setSupportFile(e.target.files?.[0] ?? null)}
                className="w-full text-xs text-ink-muted"
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-xl bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            Submit Request
          </button>
        </form>

        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-ink">My Request History</h2>
          {loading ? (
            <ServiceLoading />
          ) : requests.length === 0 ? (
            <ServiceEmpty message="No certificate requests submitted yet" />
          ) : (
            requests.map((req) => (
              <article key={req.id} className="rounded-2xl border border-border bg-surface-elevated p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">{req.certificate_type}</h3>
                    <p className="mt-0.5 text-xs text-ink-subtle">
                      {req.student_id_number} · {req.department} · {req.course_semester} · Submitted{' '}
                      {new Date(req.created_at).toLocaleDateString()}
                    </p>
                  </div>
                  <StatusPill status={req.status} />
                </div>
                <p className="mt-2 text-xs text-ink-muted">
                  <strong className="text-ink">Purpose:</strong> {req.purpose}
                </p>
                {req.rejection_reason && (
                  <p className="mt-2 rounded-lg border border-rose-500/30 bg-rose-500/5 px-3 py-1.5 text-xs text-rose-700 dark:text-rose-300">
                    <strong>Rejection reason:</strong> {req.rejection_reason}
                  </p>
                )}
                {req.admin_remarks && (
                  <p className="mt-1.5 text-xs text-ink-muted">
                    <strong className="text-ink">Remarks:</strong> {req.admin_remarks}
                  </p>
                )}
                {req.issued_file_path && (
                  <button
                    type="button"
                    onClick={() => void downloadPrivate(req.issued_file_path!)}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Download Issued Certificate
                  </button>
                )}
                {(historyMap[req.id] ?? []).length > 0 && (
                  <ul className="mt-3 space-y-1 border-t border-border pt-2.5 text-[11px] text-ink-subtle">
                    {(historyMap[req.id] ?? []).map((h) => (
                      <li key={h.id}>
                        • <strong>{h.status}</strong> ({new Date(h.created_at).toLocaleString()})
                        {h.note ? ` — ${h.note}` : ''}
                      </li>
                    ))}
                  </ul>
                )}
              </article>
            ))
          )}
        </section>
      </div>
    </ServiceShell>
  );
}
