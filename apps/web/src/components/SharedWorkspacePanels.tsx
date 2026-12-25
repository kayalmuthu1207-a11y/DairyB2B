import { useState, type FormEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { type AuthSession } from '../lib/api';
import {
  badgeClassForStatus,
  formatEnumLabel,
  formatInrPaise,
  liveApi,
  type LiveComplaint,
  type LiveInvoice,
} from '../lib/marketplace-api';

type Feedback = { type: 'error' | 'success'; message: string };

function errMsg(error: unknown): string {
  return error instanceof Error ? error.message : 'The request could not be completed.';
}

/* ==========================================================================
   Shared Live Notifications Panel
   ========================================================================== */
export function LiveNotificationsPanel({ session }: { session: AuthSession }) {
  const queryClient = useQueryClient();
  const isDemoUser = Boolean(session.user.isDemo);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  const notificationsQuery = useQuery({
    queryKey: ['live-notifications'],
    queryFn: () => liveApi.listNotifications(session.accessToken),
    retry: false,
  });

  async function markOne(id: string) {
    setBusyId(id);
    setFeedback(null);
    try {
      await liveApi.markNotificationRead(session.accessToken, id);
      await queryClient.invalidateQueries({ queryKey: ['live-notifications'] });
      await queryClient.invalidateQueries({ queryKey: ['live-notifications-unread'] });
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setBusyId(null);
    }
  }

  async function markAll() {
    setMarkingAll(true);
    setFeedback(null);
    try {
      const res = await liveApi.markAllNotificationsRead(session.accessToken);
      setFeedback({
        type: 'success',
        message: res.updatedCount > 0 ? `Marked ${res.updatedCount} notifications as read.` : 'All notifications are already read.',
      });
      await queryClient.invalidateQueries({ queryKey: ['live-notifications'] });
      await queryClient.invalidateQueries({ queryKey: ['live-notifications-unread'] });
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setMarkingAll(false);
    }
  }

  const rows = notificationsQuery.data ?? [];
  const unreadCount = rows.filter((n) => !n.readAt).length;

  return (
    <div className="workspace-content">
      {feedback && (
        <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
          {feedback.message}
        </p>
      )}

      <section className="workspace-card">
        <div className="workspace-card-heading mfg-toolbar-wrap">
          <div>
            <p className="eyebrow eyebrow-dark">In-app alerts</p>
            <h2>Notifications ({unreadCount} unread)</h2>
          </div>
          <button
            type="button"
            className="button button-secondary button-sm"
            disabled={isDemoUser || markingAll || unreadCount === 0}
            onClick={() => void markAll()}
          >
            {markingAll ? 'Updating…' : 'Mark all as read'}
          </button>
        </div>

        {notificationsQuery.isLoading && <div className="dl-notice">Loading notifications…</div>}
        {notificationsQuery.isError && (
          <p className="form-feedback error" role="alert">{errMsg(notificationsQuery.error)}</p>
        )}
        {!notificationsQuery.isLoading && !notificationsQuery.isError && rows.length === 0 && (
          <p className="empty-state">No notifications yet.</p>
        )}

        <div className="mfg-order-stack">
          {rows.map((item) => (
            <article className="mfg-order-card" key={item.id}>
              <div className="mfg-order-header">
                <div>
                  <div className="mfg-order-title-row">
                    <strong>{item.title}</strong>
                    <span className={`business-status ${item.readAt ? 'status-draft' : 'status-approved'}`}>
                      {item.readAt ? 'Read' : 'Unread'}
                    </span>
                  </div>
                  <p className="mfg-order-customer">{item.body}</p>
                  <p className="workspace-muted">
                    {new Date(item.createdAt).toLocaleString()} · Email delivery: {item.emailStatus}
                  </p>
                </div>
                {!isDemoUser && !item.readAt && (
                  <button
                    type="button"
                    className="button button-secondary button-sm"
                    disabled={busyId === item.id}
                    onClick={() => void markOne(item.id)}
                  >
                    {busyId === item.id ? 'Saving…' : 'Mark read'}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}

/* ==========================================================================
   Shared Live Compliance Panel (Business Owner / Staff view)
   ========================================================================== */
export function LiveCompliancePanel({ session }: { session: AuthSession }) {
  const queryClient = useQueryClient();
  const isDemoUser = Boolean(session.user.isDemo);
  const isOwner = session.user.role === 'manufacturer_owner' || session.user.role === 'retailer_owner';
  const canManage = isOwner && !isDemoUser;
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [uploadingId, setUploadingId] = useState<string | null>(null);

  const complianceQuery = useQuery({
    queryKey: ['live-compliance', session.user.businessId],
    queryFn: () => liveApi.listCompliance(session.accessToken),
    enabled: Boolean(session.user.businessId),
    retry: false,
  });

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const validFrom = String(data.get('validFrom') ?? '').trim();
    const expiryDate = String(data.get('expiryDate') ?? '').trim();
    if (validFrom && expiryDate && expiryDate <= validFrom) {
      setFeedback({ type: 'error', message: 'Expiry date must be after the valid-from date.' });
      return;
    }
    setIsSaving(true);
    setFeedback(null);
    try {
      await liveApi.createCompliance(session.accessToken, {
        fssaiNumber: String(data.get('fssaiNumber') ?? '').trim(),
        licenceType: String(data.get('licenceType') ?? 'state_licence'),
        validFrom,
        expiryDate,
        gstin: String(data.get('gstin') ?? '').trim() || null,
        documentReference: String(data.get('documentReference') ?? '').trim() || null,
      });
      form.reset();
      setFeedback({ type: 'success', message: 'Compliance record submitted for platform admin review.' });
      await queryClient.invalidateQueries({ queryKey: ['live-compliance'] });
      await queryClient.invalidateQueries({ queryKey: ['business', session.user.businessId] });
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setIsSaving(false);
    }
  }

  async function handleUpload(recordId: string, file: File | undefined) {
    if (!file) return;
    setUploadingId(recordId);
    setFeedback(null);
    try {
      await liveApi.uploadComplianceDocument(session.accessToken, recordId, file);
      setFeedback({ type: 'success', message: `Uploaded "${file.name}". Status is queued for admin review.` });
      await queryClient.invalidateQueries({ queryKey: ['live-compliance'] });
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setUploadingId(null);
    }
  }

  async function handleDownload(recordId: string, fileName: string) {
    setFeedback(null);
    try {
      await liveApi.downloadComplianceDocument(session.accessToken, recordId, fileName);
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    }
  }

  if (!session.user.businessId) {
    return (
      <div className="workspace-content">
        <div className="review-notice">Create and link a business profile before submitting FSSAI/GSTIN compliance records.</div>
      </div>
    );
  }

  const records = complianceQuery.data ?? [];

  return (
    <div className="workspace-content">
      {feedback && (
        <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
          {feedback.message}
        </p>
      )}

      {isDemoUser && (
        <div className="review-notice">
          Read-only demo: Compliance submissions and document uploads are disabled. Existing documents remain downloadable.
        </div>
      )}

      <div className="mfg-two-col-layout">
        {canManage && (
          <section className="workspace-card mfg-sticky-card">
            <p className="eyebrow eyebrow-dark">FSSAI &amp; Tax compliance</p>
            <h2>Submit compliance record</h2>
            <p className="workspace-muted">
              Compliance submissions undergo manual platform admin review and are not checked against external government registries.
            </p>
            <form className="workspace-form" onSubmit={handleSubmit}>
              <label className="form-field">
                <span>FSSAI licence number</span>
                <input name="fssaiNumber" minLength={6} maxLength={32} required placeholder="10023041000123" />
              </label>
              <label className="form-field">
                <span>Licence type</span>
                <select name="licenceType" defaultValue="state_licence">
                  <option value="basic_registration">Basic registration</option>
                  <option value="state_licence">State licence</option>
                  <option value="central_licence">Central licence</option>
                </select>
              </label>
              <div className="workspace-form-grid">
                <label className="form-field">
                  <span>Valid from</span>
                  <input name="validFrom" type="date" required />
                </label>
                <label className="form-field">
                  <span>Expiry date</span>
                  <input name="expiryDate" type="date" required />
                </label>
              </div>
              <label className="form-field">
                <span>GSTIN (optional)</span>
                <input name="gstin" maxLength={20} placeholder="29AAACM1234F1Z5" />
              </label>
              <label className="form-field">
                <span>Document reference note (optional)</span>
                <input name="documentReference" maxLength={300} placeholder="FSSAI Form C certificate" />
              </label>
              <button type="submit" className="button button-primary" disabled={isSaving}>
                {isSaving ? 'Submitting…' : 'Submit for review'}
              </button>
            </form>
          </section>
        )}

        <section className="workspace-card">
          <div className="workspace-card-heading">
            <div>
              <p className="eyebrow eyebrow-dark">Verification ledger</p>
              <h2>Submitted compliance records</h2>
            </div>
            <span className="record-count">{records.length}</span>
          </div>

          {complianceQuery.isLoading && <div className="dl-notice">Loading compliance records…</div>}
          {complianceQuery.isError && (
            <p className="form-feedback error" role="alert">{errMsg(complianceQuery.error)}</p>
          )}
          {!complianceQuery.isLoading && !complianceQuery.isError && records.length === 0 && (
            <p className="empty-state">No compliance records submitted yet.</p>
          )}

          <div className="mfg-order-stack">
            {records.map((rec) => (
              <article className="mfg-order-card" key={rec.id}>
                <div className="mfg-order-header">
                  <div>
                    <div className="mfg-order-title-row">
                      <strong className="tabular-nums">FSSAI {rec.fssaiNumber}</strong>
                      <span className={`business-status ${badgeClassForStatus(rec.status)}`}>
                        {formatEnumLabel(rec.status)}
                      </span>
                    </div>
                    <p className="mfg-order-customer">
                      {formatEnumLabel(rec.licenceType)} · Valid {rec.validFrom} to {rec.expiryDate}
                      {rec.gstin ? ` · GSTIN ${rec.gstin}` : ''}
                    </p>
                    {rec.reviewNotes && <p className="workspace-muted">Review note: {rec.reviewNotes}</p>}
                  </div>
                </div>

                <div className="mfg-order-footer">
                  <div>
                    {rec.documentFileName ? (
                      <button
                        type="button"
                        className="button button-secondary button-sm"
                        onClick={() => void handleDownload(rec.id, rec.documentFileName!)}
                      >
                        Download {rec.documentFileName}
                      </button>
                    ) : (
                      <span className="workspace-muted">No document file uploaded yet</span>
                    )}
                  </div>
                  {canManage && (
                    <label className="button button-ghost button-sm">
                      {uploadingId === rec.id ? 'Uploading…' : rec.documentFileName ? 'Replace PDF/Image' : 'Upload PDF/Image'}
                      <input
                        type="file"
                        accept=".pdf,image/jpeg,image/png,image/webp"
                        hidden
                        disabled={uploadingId === rec.id}
                        onChange={(e) => void handleUpload(rec.id, e.target.files?.[0])}
                      />
                    </label>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

/* ==========================================================================
   Shared Live Team & Staff Panel (Owner-only management)
   ========================================================================== */
export function LiveTeamStaffPanel({
  session,
  workspaceType,
  locations,
}: {
  session: AuthSession;
  workspaceType: 'manufacturer' | 'retailer';
  locations: Array<{ id: string; name: string; status: string }>;
}) {
  const queryClient = useQueryClient();
  const isDemoUser = Boolean(session.user.isDemo);
  const isOwner = session.user.role === 'manufacturer_owner' || session.user.role === 'retailer_owner';
  const canManage = isOwner && !isDemoUser;
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);
  const [selectedLocIds, setSelectedLocIds] = useState<string[]>([]);

  const staffQuery = useQuery({
    queryKey: ['live-staff', session.user.businessId],
    queryFn: () => liveApi.listStaff(session.accessToken),
    enabled: isOwner && Boolean(session.user.businessId),
    retry: false,
  });

  if (!isOwner) {
    return (
      <div className="workspace-content">
        <div className="dl-notice">Only business owners can create and manage staff accounts.</div>
      </div>
    );
  }

  if (!session.user.businessId) {
    return (
      <div className="workspace-content">
        <div className="review-notice">Create your business profile and at least one location before adding staff.</div>
      </div>
    );
  }

  function toggleLocation(id: string) {
    setSelectedLocIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  async function handleCreateStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (selectedLocIds.length === 0) {
      setFeedback({ type: 'error', message: 'Select at least one location assignment for this staff account.' });
      return;
    }
    const form = event.currentTarget;
    const data = new FormData(form);
    setIsCreating(true);
    setFeedback(null);
    try {
      const assignments = selectedLocIds.map((id) =>
        workspaceType === 'manufacturer' ? { productionUnitId: id } : { retailerBranchId: id },
      );
      await liveApi.createStaff(session.accessToken, {
        fullName: String(data.get('fullName') ?? '').trim(),
        email: String(data.get('email') ?? '').trim(),
        phone: String(data.get('phone') ?? '').trim() || null,
        initialPassword: String(data.get('initialPassword') ?? ''),
        assignments,
      });
      form.reset();
      setSelectedLocIds([]);
      setFeedback({ type: 'success', message: 'Staff account created with forced password rotation on first login.' });
      await queryClient.invalidateQueries({ queryKey: ['live-staff'] });
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setIsCreating(false);
    }
  }

  async function toggleStaffStatus(staffId: string, currentStatus: 'active' | 'disabled') {
    setTogglingId(staffId);
    setFeedback(null);
    try {
      await liveApi.updateStaff(session.accessToken, staffId, {
        status: currentStatus === 'active' ? 'disabled' : 'active',
      });
      await queryClient.invalidateQueries({ queryKey: ['live-staff'] });
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setTogglingId(null);
    }
  }

  const staffList = staffQuery.data ?? [];

  return (
    <div className="workspace-content">
      {feedback && (
        <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
          {feedback.message}
        </p>
      )}

      {isDemoUser && (
        <div className="review-notice">
          Read-only demo: Creating or updating staff accounts is disabled.
        </div>
      )}

      <div className="mfg-two-col-layout">
        {canManage && (
          <section className="workspace-card mfg-sticky-card">
          <p className="eyebrow eyebrow-dark">Team access</p>
          <h2>Add {workspaceType} staff</h2>
          <p className="workspace-muted">Staff members can only access their assigned {workspaceType === 'manufacturer' ? 'production units' : 'branches'}.</p>
          <form className="workspace-form" onSubmit={handleCreateStaff}>
            <label className="form-field">
              <span>Full name</span>
              <input name="fullName" required maxLength={160} placeholder="Priya Nair" />
            </label>
            <label className="form-field">
              <span>Email</span>
              <input name="email" type="email" required placeholder="staff@company.com" />
            </label>
            <label className="form-field">
              <span>Phone (optional)</span>
              <input name="phone" maxLength={32} placeholder="+91-98000-00001" />
            </label>
            <label className="form-field">
              <span>Temporary password</span>
              <input
                name="initialPassword"
                type="password"
                minLength={12}
                maxLength={72}
                pattern="(?=.*[A-Za-z])(?=.*[0-9]).{12,72}"
                title="Use 12 to 72 characters, including at least one letter and one number."
                required
              />
              <small>12–72 characters, with at least one letter and one number.</small>
            </label>
            <div className="admin-checkbox-group">
              <span className="meta-label">
                Assigned {workspaceType === 'manufacturer' ? 'production units' : 'branches'}
              </span>
              {locations.length === 0 ? (
                <p className="workspace-muted">Add a location first before creating staff.</p>
              ) : (
                locations.map((loc) => (
                  <label className="admin-checkbox-row" key={loc.id}>
                    <input
                      type="checkbox"
                      checked={selectedLocIds.includes(loc.id)}
                      onChange={() => toggleLocation(loc.id)}
                    />
                    <span>{loc.name}</span>
                    <span className={`business-status ${badgeClassForStatus(loc.status)}`}>
                      {formatEnumLabel(loc.status)}
                    </span>
                  </label>
                ))
              )}
            </div>
            <button type="submit" className="button button-primary" disabled={isCreating || locations.length === 0}>
              {isCreating ? 'Creating…' : 'Create staff account'}
            </button>
          </form>
          </section>
        )}

        <section className="workspace-card">
          <div className="workspace-card-heading">
            <div>
              <p className="eyebrow eyebrow-dark">Organization directory</p>
              <h2>Staff accounts</h2>
            </div>
            <span className="record-count">{staffList.length}</span>
          </div>

          {staffQuery.isLoading && <div className="dl-notice">Loading staff…</div>}
          {staffQuery.isError && (
            <p className="form-feedback error" role="alert">{errMsg(staffQuery.error)}</p>
          )}
          {!staffQuery.isLoading && !staffQuery.isError && staffList.length === 0 && (
            <p className="empty-state">No staff accounts created yet.</p>
          )}

          <div className="mfg-order-stack">
            {staffList.map((member) => (
              <article className="mfg-order-card" key={member.id}>
                <div className="mfg-order-header">
                  <div>
                    <div className="mfg-order-title-row">
                      <strong>{member.fullName}</strong>
                      <span className={`business-status ${badgeClassForStatus(member.status)}`}>
                        {member.status}
                      </span>
                      {member.mustChangePassword && (
                        <span className="dl-badge dl-badge-pending">Temp password pending</span>
                      )}
                    </div>
                    <p className="mfg-order-customer">{member.email}{member.phone ? ` · ${member.phone}` : ''}</p>
                    <p className="workspace-muted">
                      Locations:{' '}
                      {member.assignments
                        .map((a) => a.productionUnit?.name ?? a.retailerBranch?.name ?? a.productionUnitId ?? a.retailerBranchId)
                        .filter(Boolean)
                        .join(', ') || 'None'}
                    </p>
                  </div>
                  {canManage && (
                    <button
                      type="button"
                      className="button button-secondary button-sm"
                      disabled={togglingId === member.id}
                      onClick={() => void toggleStaffStatus(member.id, member.status)}
                    >
                      {togglingId === member.id ? 'Updating…' : member.status === 'active' ? 'Disable' : 'Enable'}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

/* ==========================================================================
   Shared Live Complaints Panel
   ========================================================================== */
export function LiveComplaintsPanel({ session }: { session: AuthSession }) {
  const queryClient = useQueryClient();
  const isDemoUser = Boolean(session.user.isDemo);
  const isPlatformAdmin = session.user.role === 'platform_admin';
  const isRetailer = session.user.role === 'retailer_owner' || session.user.role === 'retailer_staff';
  const canResolve = !isDemoUser && (session.user.role === 'manufacturer_owner' || isPlatformAdmin);
  const hasComplaintScope = isPlatformAdmin || Boolean(session.user.businessId);

  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [uploadingComplaintId, setUploadingComplaintId] = useState<string | null>(null);
  const [resolvingComplaint, setResolvingComplaint] = useState<LiveComplaint | null>(null);
  const [nextStatus, setNextStatus] = useState<'in_review' | 'resolved'>('in_review');
  const [resolutionNote, setResolutionNote] = useState('');
  const [isUpdating, setIsUpdating] = useState(false);

  const complaintsQuery = useQuery({
    queryKey: ['live-complaints', session.user.role, session.user.businessId ?? 'platform'],
    queryFn: () => liveApi.listComplaints(session.accessToken),
    enabled: hasComplaintScope,
    retry: false,
  });

  if (!hasComplaintScope) {
    return (
      <div className="workspace-content">
        <div className="review-notice">Create and link a business profile before viewing or managing order complaints.</div>
      </div>
    );
  }

  async function handleEvidenceUpload(complaintId: string, file: File | undefined) {
    if (!file) return;
    setUploadingComplaintId(complaintId);
    setFeedback(null);
    try {
      await liveApi.uploadComplaintEvidence(session.accessToken, complaintId, file);
      setFeedback({ type: 'success', message: `Evidence "${file.name}" attached.` });
      await queryClient.invalidateQueries({ queryKey: ['live-complaints'] });
      await queryClient.invalidateQueries({ queryKey: ['live-orders'] });
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setUploadingComplaintId(null);
    }
  }

  async function submitResolution(event: FormEvent) {
    event.preventDefault();
    if (!resolvingComplaint) return;
    setIsUpdating(true);
    setFeedback(null);
    try {
      await liveApi.updateComplaint(session.accessToken, resolvingComplaint.id, {
        status: nextStatus,
        resolutionNote: resolutionNote.trim() || null,
      });
      setResolvingComplaint(null);
      setResolutionNote('');
      setFeedback({ type: 'success', message: `Complaint marked ${formatEnumLabel(nextStatus)}.` });
      await queryClient.invalidateQueries({ queryKey: ['live-complaints'] });
    } catch (error) {
      setFeedback({ type: 'error', message: errMsg(error) });
    } finally {
      setIsUpdating(false);
    }
  }

  const rows = complaintsQuery.data ?? [];

  return (
    <div className="workspace-content">
      {feedback && (
        <p className={`form-feedback ${feedback.type}`} role={feedback.type === 'error' ? 'alert' : 'status'}>
          {feedback.message}
        </p>
      )}

      {isDemoUser && (
        <div className="review-notice">
          Read-only demo: Updating complaint statuses and uploading evidence are disabled.
        </div>
      )}

      <section className="workspace-card">
        <div className="workspace-card-heading">
          <div>
            <p className="eyebrow eyebrow-dark">Order quality &amp; exceptions</p>
            <h2>Complaints</h2>
          </div>
          <span className="record-count">{rows.length}</span>
        </div>

        {complaintsQuery.isLoading && <div className="dl-notice">Loading complaints…</div>}
        {complaintsQuery.isError && (
          <div className="form-feedback error" role="alert">
            <span>{errMsg(complaintsQuery.error)}</span>{' '}
            <button type="button" className="inline-link" onClick={() => void complaintsQuery.refetch()}>
              Retry
            </button>
          </div>
        )}
        {!complaintsQuery.isLoading && !complaintsQuery.isError && rows.length === 0 && (
          <p className="empty-state">No complaints reported.</p>
        )}

        <div className="mfg-order-stack">
          {rows.map((cmp) => (
            <article className="mfg-order-card" key={cmp.id}>
              <div className="mfg-order-header">
                <div>
                  <div className="mfg-order-title-row">
                    <strong className="tabular-nums">{cmp.order?.orderNumber ?? cmp.orderId}</strong>
                    <span className="dl-badge dl-badge-neutral">{formatEnumLabel(cmp.type)}</span>
                    <span className={`business-status ${badgeClassForStatus(cmp.status)}`}>
                      {formatEnumLabel(cmp.status)}
                    </span>
                  </div>
                  <p className="mfg-order-customer">
                    {cmp.order?.retailerBusiness?.displayName ?? 'Retailer'} →{' '}
                    {cmp.order?.manufacturerBusiness?.displayName ?? 'Manufacturer'}
                  </p>
                  <p>{cmp.description}</p>
                  {cmp.resolutionNote && (
                    <p className="workspace-muted">Resolution: {cmp.resolutionNote}</p>
                  )}
                </div>
                {canResolve && cmp.status !== 'resolved' && (
                  <button
                    type="button"
                    className="button button-secondary button-sm"
                    onClick={() => {
                      setResolvingComplaint(cmp);
                      setNextStatus(cmp.status === 'open' ? 'in_review' : 'resolved');
                      setResolutionNote(cmp.resolutionNote ?? '');
                    }}
                  >
                    Update status
                  </button>
                )}
              </div>

              <div className="mfg-order-footer">
                <div className="mfg-quick-actions">
                  {cmp.evidence.map((ev) => (
                    <button
                      key={ev.id}
                      type="button"
                      className="button button-ghost button-sm"
                      onClick={() =>
                        void liveApi
                          .downloadComplaintEvidence(session.accessToken, ev.id, ev.fileName)
                          .catch((e) => setFeedback({ type: 'error', message: errMsg(e) }))
                      }
                    >
                      {ev.fileName}
                    </button>
                  ))}
                  {cmp.evidence.length === 0 && (
                    <span className="workspace-muted">No evidence uploaded</span>
                  )}
                </div>

                {!isDemoUser && isRetailer && cmp.status !== 'resolved' && (
                  <label className="button button-secondary button-sm">
                    {uploadingComplaintId === cmp.id ? 'Uploading…' : 'Attach evidence'}
                    <input
                      type="file"
                      accept=".pdf,image/jpeg,image/png,image/webp"
                      hidden
                      disabled={uploadingComplaintId === cmp.id}
                      onChange={(e) => void handleEvidenceUpload(cmp.id, e.target.files?.[0])}
                    />
                  </label>
                )}
              </div>
            </article>
          ))}
        </div>
      </section>

      {resolvingComplaint && (
        <div className="admin-modal-backdrop" role="presentation">
          <div className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="cmp-modal-title">
            <p className="eyebrow eyebrow-dark">Complaint resolution</p>
            <h2 id="cmp-modal-title">Update complaint {resolvingComplaint.order?.orderNumber ?? ''}</h2>
            <form className="workspace-form" onSubmit={submitResolution}>
              <label className="form-field">
                <span>Status</span>
                <select value={nextStatus} onChange={(e) => setNextStatus(e.target.value as 'in_review' | 'resolved')}>
                  <option value="in_review">In review</option>
                  <option value="resolved">Resolved</option>
                </select>
              </label>
              <label className="form-field">
                <span>Resolution note {nextStatus === 'resolved' ? '(required)' : '(optional)'}</span>
                <textarea
                  rows={3}
                  value={resolutionNote}
                  required={nextStatus === 'resolved'}
                  minLength={nextStatus === 'resolved' ? 3 : 0}
                  onChange={(e) => setResolutionNote(e.target.value)}
                />
              </label>
              <div className="admin-modal-actions">
                <button type="button" className="button button-ghost" disabled={isUpdating} onClick={() => setResolvingComplaint(null)}>
                  Cancel
                </button>
                <button type="submit" className="button button-primary" disabled={isUpdating}>
                  {isUpdating ? 'Saving…' : 'Save update'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

/* ==========================================================================
   Shared Live Invoice Modal
   ========================================================================== */
function snapshotText(snapshot: Record<string, unknown>, key: string): string | null {
  const value = snapshot[key];
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function formatSnapshotAddress(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null;
  const addr = raw as Record<string, unknown>;
  const parts = [addr.line1, addr.line2, addr.city, addr.state, addr.postalCode]
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
  return parts.length > 0 ? parts.join(', ') : null;
}

export function LiveInvoiceModal({
  invoice,
  onClose,
}: {
  invoice: LiveInvoice;
  onClose: () => void;
}) {
  const sellerName = snapshotText(invoice.sellerSnapshot, 'displayName') ?? snapshotText(invoice.sellerSnapshot, 'legalName');
  const sellerLegal = snapshotText(invoice.sellerSnapshot, 'legalName');
  const sellerEmail = snapshotText(invoice.sellerSnapshot, 'email');
  const sellerPhone = snapshotText(invoice.sellerSnapshot, 'phone');
  const sellerGstin = snapshotText(invoice.sellerSnapshot, 'gstin');
  const sellerFssai = snapshotText(invoice.sellerSnapshot, 'fssaiNumber');
  const sellerDisclaimer = snapshotText(invoice.sellerSnapshot, 'unverifiedDisclaimer');

  const buyerName = snapshotText(invoice.buyerSnapshot, 'displayName') ?? snapshotText(invoice.buyerSnapshot, 'legalName');
  const buyerLegal = snapshotText(invoice.buyerSnapshot, 'legalName');
  const buyerBranch = snapshotText(invoice.buyerSnapshot, 'branchName');
  const buyerAddress = formatSnapshotAddress(invoice.buyerSnapshot.branchAddress);
  const buyerGstin = snapshotText(invoice.buyerSnapshot, 'gstin');
  const buyerFssai = snapshotText(invoice.buyerSnapshot, 'fssaiNumber');

  return (
    <div className="admin-modal-backdrop" role="presentation">
      <div className="admin-modal" role="dialog" aria-modal="true" aria-labelledby="invoice-modal-title">
        <p className="eyebrow eyebrow-dark">Simulated order invoice</p>
        <div className="mfg-order-title-row">
          <h2 id="invoice-modal-title">{invoice.invoiceNumber}</h2>
          <span className={`business-status ${badgeClassForStatus(invoice.status)}`}>
            {formatEnumLabel(invoice.status)}
          </span>
        </div>
        <p className="workspace-muted">
          Issued {new Date(invoice.issuedAt).toLocaleString()}
          {invoice.notice ? ` · ${invoice.notice}` : ''}
        </p>

        {(sellerName || buyerName) && (
          <div className="workspace-form-grid mfg-spaced-notice">
            {sellerName && (
              <div className="ret-branch-preview">
                <strong>Seller: {sellerName}</strong>
                {sellerLegal && sellerLegal !== sellerName && <span>Legal name: {sellerLegal}</span>}
                {(sellerEmail || sellerPhone) && (
                  <span>{[sellerEmail, sellerPhone].filter(Boolean).join(' · ')}</span>
                )}
                {(sellerGstin || sellerFssai) && (
                  <span>
                    {sellerGstin ? `GSTIN: ${sellerGstin}` : ''}
                    {sellerGstin && sellerFssai ? ' · ' : ''}
                    {sellerFssai ? `FSSAI: ${sellerFssai}` : ''}
                  </span>
                )}
                {sellerDisclaimer && <span>{sellerDisclaimer}</span>}
              </div>
            )}
            {buyerName && (
              <div className="ret-branch-preview">
                <strong>Buyer: {buyerName}</strong>
                {buyerLegal && buyerLegal !== buyerName && <span>Legal name: {buyerLegal}</span>}
                {buyerBranch && <span>Branch: {buyerBranch}</span>}
                {buyerAddress && <span>{buyerAddress}</span>}
                {(buyerGstin || buyerFssai) && (
                  <span>
                    {buyerGstin ? `GSTIN: ${buyerGstin}` : ''}
                    {buyerGstin && buyerFssai ? ' · ' : ''}
                    {buyerFssai ? `FSSAI: ${buyerFssai}` : ''}
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        <div className="dl-table-wrap mfg-spaced-notice">
          <table className="dl-table">
            <thead>
              <tr>
                <th>Item</th>
                <th>Qty</th>
                <th>Unit price</th>
                <th>Line total</th>
              </tr>
            </thead>
            <tbody>
              {invoice.lineSnapshot.map((line) => (
                <tr key={line.sku}>
                  <td>
                    <strong>{line.productName}</strong>
                    <div className="workspace-muted">{line.variantName} · {line.sku}</div>
                  </td>
                  <td className="tabular-nums">{line.quantity} {line.saleUnit}</td>
                  <td className="tabular-nums">{formatInrPaise(line.unitPricePaise)}</td>
                  <td className="tabular-nums">{formatInrPaise(line.lineTotalPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="order-history mfg-spaced-notice">
          <p className="order-total"><span>Subtotal</span><strong className="tabular-nums">{formatInrPaise(invoice.subtotalPaise)}</strong></p>
          <p className="order-total"><span>Delivery charge</span><strong className="tabular-nums">{formatInrPaise(invoice.deliveryChargePaise)}</strong></p>
          <p className="order-total order-total-final"><span>Total</span><strong className="tabular-nums">{formatInrPaise(invoice.totalPaise)}</strong></p>
        </div>

        <div className="admin-modal-actions">
          <button type="button" className="button button-primary" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
