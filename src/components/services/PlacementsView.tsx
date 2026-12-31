import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { Briefcase, Download, Loader2, Upload } from 'lucide-react';
import { useAuth } from '../../hooks/authContext';
import { getSupabaseClient } from '../../lib/supabaseClient';
import type {
  PlacementApplicationRecord,
  PlacementOpportunityRecord,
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

export function PlacementsView(props: ServiceViewNavProps) {
  const supabase = getSupabaseClient();
  const { user, profile } = useAuth();
  const [opportunities, setOpportunities] = useState<PlacementOpportunityRecord[]>([]);
  const [applications, setApplications] = useState<PlacementApplicationRecord[]>([]);
  const [tab, setTab] = useState<'placement' | 'internship' | 'applications'>('placement');
  const [loading, setLoading] = useState(false);
  const [missingTable, setMissingTable] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Application modal
  const [applyingOpp, setApplyingOpp] = useState<PlacementOpportunityRecord | null>(null);
  const [studentName, setStudentName] = useState(profile?.full_name ?? '');
  const [department, setDepartment] = useState(profile?.department ?? '');
  const [coverNote, setCoverNote] = useState('');
  const [resumeFile, setResumeFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (profile?.full_name && !studentName) setStudentName(profile.full_name);
    if (profile?.department && !department) setDepartment(profile.department);
  }, [profile, studentName, department]);

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    setLoading(true);
    setMissingTable(false);
    try {
      const [oRes, aRes] = await Promise.all([
        supabase
          .from('placement_opportunities')
          .select('*')
          .in('status', ['published', 'closed'])
          .order('deadline', { ascending: true }),
        supabase
          .from('placement_applications')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false }),
      ]);
      if (isTableMissingError(oRes.error)) {
        setMissingTable(true);
        return;
      }
      if (oRes.data) setOpportunities(oRes.data as PlacementOpportunityRecord[]);
      if (aRes.data) setApplications(aRes.data as PlacementApplicationRecord[]);
    } finally {
      setLoading(false);
    }
  }, [supabase, user]);

  useEffect(() => {
    void load();
  }, [load]);

  const appliedOppIds = useMemo(
    () => new Set(applications.map((a) => a.opportunity_id)),
    [applications],
  );
  const oppById = useMemo(
    () => new Map(opportunities.map((o) => [o.id, o])),
    [opportunities],
  );

  const handleApply = async (e: FormEvent) => {
    e.preventDefault();
    if (!supabase || !user || !applyingOpp) return;
    setSubmitting(true);
    setNotice(null);
    try {
      let resumePath: string | null = null;
      let resumeName: string | null = null;
      if (resumeFile) {
        const up = await uploadServiceAttachment({
          bucket: 'service-private-docs',
          ownerId: user.id,
          folder: 'resumes',
          file: resumeFile,
          allowedExtensions: ['pdf'],
        });
        if ('error' in up) {
          setNotice({ kind: 'error', text: up.error });
          return;
        }
        resumePath = up.path;
        resumeName = up.name;
      }

      const { error } = await supabase.from('placement_applications').insert({
        opportunity_id: applyingOpp.id,
        user_id: user.id,
        student_name: studentName.trim(),
        student_email: user.email ?? '',
        department: department.trim(),
        cover_note: coverNote.trim(),
        resume_path: resumePath,
        resume_name: resumeName,
        status: 'Applied',
      });
      if (error) {
        setNotice({
          kind: 'error',
          text: error.code === '23505' ? 'You have already applied to this opportunity.' : error.message,
        });
        return;
      }
      setApplyingOpp(null);
      setCoverNote('');
      setResumeFile(null);
      setNotice({ kind: 'success', text: 'Application submitted! Your resume is stored privately.' });
      await load();
    } finally {
      setSubmitting(false);
    }
  };

  const list = opportunities.filter((o) => o.opportunity_type === tab);

  return (
    <ServiceShell
      title="Placement & Internship"
      subtitle="Official campus placement drives, internships, and private application tracking"
      icon={Briefcase}
      loading={loading}
      onRefresh={() => void load()}
      notice={notice}
      onDismissNotice={() => setNotice(null)}
      {...props}
    >
      <div className="space-y-4">
        {missingTable && <MissingMigrationBanner />}

        <div className="inline-flex rounded-xl border border-border bg-surface-elevated p-1 text-xs font-medium">
          {([
            { id: 'placement', label: 'Placements' },
            { id: 'internship', label: 'Internships' },
            { id: 'applications', label: `My Applications (${applications.length})` },
          ] as const).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded-lg px-3 py-1 transition ${
                tab === t.id ? 'bg-accent text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <ServiceLoading />
        ) : tab === 'applications' ? (
          applications.length === 0 ? (
            <ServiceEmpty message="No placement or internship applications submitted yet" />
          ) : (
            <div className="space-y-2.5">
              {applications.map((app) => {
                const opp = oppById.get(app.opportunity_id);
                return (
                  <article key={app.id} className="rounded-2xl border border-border bg-surface-elevated p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-ink">
                          {opp ? `${opp.company_name} — ${opp.role_title}` : 'Opportunity'}
                        </h3>
                        <p className="text-xs text-ink-subtle">
                          Applied {new Date(app.created_at).toLocaleDateString()}
                          {app.resume_name ? ` · Resume: ${app.resume_name}` : ''}
                        </p>
                      </div>
                      <StatusPill status={app.status} />
                    </div>
                    {app.admin_note && (
                      <p className="mt-2 text-xs text-ink-muted">
                        <strong className="text-ink">Note:</strong> {app.admin_note}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )
        ) : list.length === 0 ? (
          <ServiceEmpty
            message={`No ${tab} opportunities published yet`}
            hint="Only verified opportunities posted by the placement cell appear here."
          />
        ) : (
          <div className="space-y-3">
            {list.map((opp) => {
              const applied = appliedOppIds.has(opp.id);
              const closed =
                opp.status === 'closed' ||
                !opp.applications_enabled ||
                Boolean(opp.deadline && Date.parse(opp.deadline) < Date.now());
              return (
                <article key={opp.id} className="rounded-2xl border border-border bg-surface-elevated p-5 space-y-2.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h2 className="text-base font-semibold text-ink">{opp.role_title}</h2>
                      <p className="text-xs font-medium text-accent">{opp.company_name}</p>
                    </div>
                    <StatusPill status={opp.status === 'closed' ? 'Closed' : 'Published'} />
                  </div>
                  <p className="text-xs leading-relaxed text-ink-muted sm:text-sm">{opp.description}</p>
                  <div className="grid gap-1.5 text-xs text-ink-muted sm:grid-cols-2">
                    {opp.eligibility && <p><strong className="text-ink">Eligibility:</strong> {opp.eligibility}</p>}
                    {opp.required_skills && <p><strong className="text-ink">Skills:</strong> {opp.required_skills}</p>}
                    {opp.compensation && <p><strong className="text-ink">CTC / Stipend:</strong> {opp.compensation}</p>}
                    {opp.deadline && (
                      <p><strong className="text-ink">Deadline:</strong> {new Date(opp.deadline).toLocaleString()}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2">
                    {opp.jd_file_path && (
                      <button
                        type="button"
                        onClick={async () => {
                          const url = await openSignedServiceFile('service-public-assets', opp.jd_file_path!);
                          if (url) window.open(url, '_blank', 'noopener,noreferrer');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        {opp.jd_file_name ?? 'Job Description'}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={applied || closed}
                      onClick={() => setApplyingOpp(opp)}
                      className="rounded-lg bg-accent px-4 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {applied ? 'Already Applied' : closed ? 'Applications Closed' : 'Apply Now'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {applyingOpp && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setApplyingOpp(null)}
        >
          <form
            onSubmit={(e) => void handleApply(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-3 rounded-2xl border border-border bg-surface p-5 shadow-xl"
          >
            <h2 className="text-base font-semibold text-ink">
              Apply — {applyingOpp.company_name}
            </h2>
            <p className="text-xs text-ink-muted">{applyingOpp.role_title}</p>
            <input
              required
              value={studentName}
              onChange={(e) => setStudentName(e.target.value)}
              placeholder="Full name"
              className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-sm text-ink"
            />
            <input
              required
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="Department"
              className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-sm text-ink"
            />
            <textarea
              rows={2}
              value={coverNote}
              onChange={(e) => setCoverNote(e.target.value)}
              placeholder="Short cover note (optional)"
              className="w-full rounded-xl border border-border bg-surface-elevated px-3 py-2 text-sm text-ink"
            />
            <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-dashed border-border bg-surface-elevated px-3 py-2 text-xs text-ink-muted">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{resumeFile ? resumeFile.name : 'Upload Resume (PDF, max 10 MB — private)'}</span>
              <input
                type="file"
                accept=".pdf"
                className="sr-only"
                onChange={(e) => setResumeFile(e.target.files?.[0] ?? null)}
              />
            </label>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setApplyingOpp(null)}
                className="rounded-lg border border-border px-3 py-1.5 text-xs text-ink-muted"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-1.5 text-xs font-semibold text-white"
              >
                {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                Submit Application
              </button>
            </div>
          </form>
        </div>
      )}
    </ServiceShell>
  );
}
