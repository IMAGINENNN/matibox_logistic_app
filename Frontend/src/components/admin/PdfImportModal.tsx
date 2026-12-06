import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  FileUp,
  PlusCircle,
  RefreshCw,
  ShieldAlert,
  Upload,
  XCircle
} from 'lucide-react';
import { api } from '../../api/client';
import {
  ImportPreviewRow,
  Kindergarten,
  PdfImportCommitResponse,
  PdfImportPreviewResponse,
  RowResolutionRequest
} from '../../types';
import { formatDisplayDate } from '../../utils/date';
import { Modal } from '../ui/Modal';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';

interface PdfImportModalProps {
  open: boolean;
  onClose: () => void;
  selectedDate: string;
  allKindergartens: Kindergarten[];
  onImported: (result: PdfImportCommitResponse) => Promise<void>;
}

type PreviewSection = 'matched' | 'new' | 'issues' | 'duplicates' | 'warnings' | 'diff';

export const PdfImportModal: React.FC<PdfImportModalProps> = ({
  open,
  onClose,
  selectedDate,
  allKindergartens,
  onImported
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<PdfImportPreviewResponse | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [activeSection, setActiveSection] = useState<PreviewSection>('matched');

  const [chosenDateMode, setChosenDateMode] = useState<'none' | 'pdf' | 'selected'>('none');
  const [applyRemovals, setApplyRemovals] = useState<boolean>(false);
  const [resolutions, setResolutions] = useState<Record<number, RowResolutionRequest>>({});

  const resetState = () => {
    setFile(null);
    setPreview(null);
    setErrorMsg(null);
    setChosenDateMode('none');
    setApplyRemovals(false);
    setResolutions({});
    setActiveSection('matched');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    if (committing) return;
    resetState();
    onClose();
  };

  const runPreview = async (selectedFile: File, overrideTargetDate?: string) => {
    setLoadingPreview(true);
    setErrorMsg(null);
    try {
      const res = await api.imports.previewPdf(selectedFile, selectedDate, overrideTargetDate);
      setPreview(res);

      if (res.ambiguousOrInvalid.length > 0) {
        setActiveSection('issues');
      } else if (res.newKindergartens.length > 0) {
        setActiveSection('new');
      } else {
        setActiveSection('matched');
      }

      if (!overrideTargetDate) {
        if (res.detectedDate && res.detectedDate === selectedDate) {
          setChosenDateMode('selected');
        } else {
          setChosenDateMode('none');
        }
      }
    } catch (err: any) {
      setPreview(null);
      setErrorMsg(err?.body?.errorMessage || err.message || 'Failed to parse delivery PDF.');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked) return;
    setFile(picked);
    setResolutions({});
    setApplyRemovals(false);
    await runPreview(picked);
  };

  const handleSelectDateChoice = async (mode: 'pdf' | 'selected') => {
    setChosenDateMode(mode);
    if (!file || !preview) return;
    const target = mode === 'pdf' && preview.detectedDate ? preview.detectedDate : selectedDate;
    await runPreview(file, target);
  };

  const effectiveTargetDate = useMemo(() => {
    if (!preview) return selectedDate;
    if (chosenDateMode === 'pdf' && preview.detectedDate) return preview.detectedDate;
    return selectedDate;
  }, [preview, chosenDateMode, selectedDate]);

  const requiresDateChoice = useMemo(() => {
    if (!preview) return false;
    if (!preview.detectedDate) return chosenDateMode === 'none';
    return preview.detectedDate !== selectedDate && chosenDateMode === 'none';
  }, [preview, selectedDate, chosenDateMode]);

  const unresolvedIssuesCount = useMemo(() => {
    if (!preview) return 0;
    return preview.ambiguousOrInvalid.filter((row) => {
      const r = resolutions[row.rowIndex];
      if (!r) return true;
      if (r.action === 'Skip') return false;
      if (r.action === 'MatchExisting') {
        const hasTime = Boolean(r.correctedTime?.trim() || row.normalizedTime);
        const hasTot = (r.correctedTotal ?? row.total ?? 0) > 0;
        return !r.targetKindergartenId || !hasTime || !hasTot;
      }
      if (r.action === 'CreateNew') {
        const hasName = Boolean((r.correctedName ?? row.name).trim());
        const hasAdr = Boolean((r.correctedAddress ?? row.address).trim());
        const hasTime = Boolean(r.correctedTime?.trim() || row.normalizedTime);
        const hasTot = (r.correctedTotal ?? row.total ?? 0) > 0;
        return !hasName || !hasAdr || !hasTime || !hasTot;
      }
      return true;
    }).length;
  }, [preview, resolutions]);

  const updateResolution = (row: ImportPreviewRow, patch: Partial<RowResolutionRequest>) => {
    setResolutions((prev) => {
      const current = prev[row.rowIndex] || {
        rowIndex: row.rowIndex,
        action: row.candidates.length > 0 ? 'MatchExisting' : 'CreateNew',
        targetKindergartenId: row.candidates[0]?.kindergartenId ?? null,
        correctedName: row.name,
        correctedAddress: row.address,
        correctedTime: row.normalizedTime ?? row.rawTime,
        correctedTotal: row.total
      };
      return {
        ...prev,
        [row.rowIndex]: { ...current, ...patch, rowIndex: row.rowIndex }
      };
    });
  };

  const handleCommit = async () => {
    if (!file || !preview || requiresDateChoice || unresolvedIssuesCount > 0 || committing) return;

    setCommitting(true);
    setErrorMsg(null);
    try {
      const result = await api.imports.commitPdf({
        file,
        targetDate: effectiveTargetDate,
        confirmDateMismatch:
          !preview.detectedDate || preview.detectedDate !== effectiveTargetDate,
        applyRemovals,
        allowRemoveCompleted: false,
        resolutions: Object.values(resolutions)
      });
      await onImported(result);
      resetState();
      onClose();
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to commit PDF import.');
    } finally {
      setCommitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={handleClose}
      title="Upload Delivery PDF"
      subtitle='Parses the "Helios- Oslo-kjøkken" summary table up to TOTALT and previews all changes before saving'
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-4">
        {/* Step 1: Upload Picker */}
        <div className="p-4 rounded-xl surface-elevated border border-dashed border-[var(--border-strong)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-primary-soft)] text-[var(--accent-primary-text)] border border-[var(--accent-primary-border)] flex items-center justify-center shrink-0">
              <FileUp className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p
                className="text-sm font-bold break-words"
                style={{ color: 'var(--text-heading)' }}
              >
                {file ? file.name : 'Choose a MATiBOX kitchen delivery PDF'}
              </p>
              <p className="text-xs mt-0.5 leading-snug" style={{ color: 'var(--text-muted)' }}>
                Extracts Barnehage, Adr, Kl, and Tot · Ignores individual meal sheets and extra
                sections
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              onChange={handleFileSelected}
              className="hidden"
              id="matibox-pdf-upload-input"
            />
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={loadingPreview}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              {file ? 'Choose different PDF' : 'Select PDF file'}
            </Button>
          </div>
        </div>

        {/* Parse / Validation Error with Retry */}
        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-xl bg-[var(--status-danger-soft)] border border-[var(--status-danger-border)] text-[var(--status-danger-text)] text-sm font-medium flex flex-wrap items-center justify-between gap-3"
          >
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              <XCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <span className="break-words">{errorMsg}</span>
            </div>
            {file && !loadingPreview && (
              <Button variant="secondary" size="xs" onClick={() => runPreview(file)}>
                <RefreshCw className="w-3.5 h-3.5" />
                Retry preview
              </Button>
            )}
          </div>
        )}

        {/* Step 2: Preview Content */}
        {preview && preview.success && (
          <div className="space-y-4">
            {/* Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-xl surface-elevated border border-[var(--border-subtle)]">
                <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  Detected PDF date
                </span>
                <div
                  className="text-sm font-bold mt-1 flex items-center gap-1.5 tabular-nums"
                  style={{ color: 'var(--text-heading)' }}
                >
                  <Calendar className="w-4 h-4 text-[var(--accent-primary-text)] shrink-0" aria-hidden="true" />
                  <span>{preview.detectedDate ? formatDisplayDate(preview.detectedDate) : 'Not detected'}</span>
                </div>
              </div>

              <div className="p-3 rounded-xl surface-elevated border border-[var(--border-subtle)]">
                <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  Matched / New
                </span>
                <div
                  className="text-sm font-bold mt-1 tabular-nums"
                  style={{ color: 'var(--text-heading)' }}
                >
                  {preview.matched.length} matched · {preview.newKindergartens.length} new
                </div>
              </div>

              <div className="p-3 rounded-xl surface-elevated border border-[var(--border-subtle)]">
                <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  TOTALT units
                </span>
                <div
                  className="text-sm font-bold mt-1 tabular-nums"
                  style={{ color: 'var(--text-heading)' }}
                >
                  {preview.parsedTotaltSum}
                  {preview.reportedTotaltSum != null && (
                    <span className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
                      {' '}
                      / PDF {preview.reportedTotaltSum}
                    </span>
                  )}
                </div>
              </div>

              <div className="p-3 rounded-xl surface-elevated border border-[var(--border-subtle)]">
                <span className="text-xs font-semibold" style={{ color: 'var(--text-muted)' }}>
                  Attention required
                </span>
                <div
                  className="text-sm font-bold mt-1 tabular-nums"
                  style={{
                    color:
                      preview.ambiguousOrInvalid.length > 0
                        ? 'var(--status-danger-text)'
                        : 'var(--status-success-text)'
                  }}
                >
                  {preview.ambiguousOrInvalid.length} issues · {preview.duplicates.length} dupes
                </div>
              </div>
            </div>

            {/* Explicit Date Mismatch Guard */}
            {(!preview.detectedDate || preview.detectedDate !== selectedDate) && (
              <div className="p-4 rounded-xl bg-[var(--status-warning-soft)] border border-[var(--status-warning-border)] space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle
                    className="w-5 h-5 text-[var(--status-warning-text)] shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div className="space-y-1 text-sm">
                    <p className="font-bold" style={{ color: 'var(--text-heading)' }}>
                      {preview.detectedDate
                        ? `Delivery date mismatch: PDF says ${formatDisplayDate(preview.detectedDate)}, selected date is ${formatDisplayDate(selectedDate)}`
                        : 'Could not detect a delivery date from the PDF summary heading'}
                    </p>
                    <p className="text-sm" style={{ color: 'var(--text-body-color)' }}>
                      Choose explicitly which date to import this delivery list into:
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {preview.detectedDate && (
                    <Button
                      type="button"
                      variant={chosenDateMode === 'pdf' ? 'primary' : 'secondary'}
                      size="sm"
                      onClick={() => handleSelectDateChoice('pdf')}
                    >
                      <Calendar className="w-4 h-4" />
                      Use PDF date ({preview.detectedDate})
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant={chosenDateMode === 'selected' ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={() => handleSelectDateChoice('selected')}
                  >
                    <Calendar className="w-4 h-4" />
                    Import into selected date ({selectedDate})
                  </Button>
                </div>
              </div>
            )}

            {/* Parser Warnings */}
            {preview.warnings.length > 0 && (
              <div className="p-3.5 rounded-xl bg-[var(--status-warning-soft)] border border-[var(--status-warning-border)] text-sm font-medium space-y-1">
                {preview.warnings.map((w, idx) => (
                  <p key={idx} style={{ color: 'var(--text-heading)' }}>
                    • {w}
                  </p>
                ))}
              </div>
            )}

            {/* Revision Diff Banner */}
            {preview.revisionDiff.hasExistingDeliveries && (
              <div className="p-4 rounded-xl surface-elevated border border-[var(--border-strong)] space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span
                    className="text-sm font-bold flex items-center gap-2"
                    style={{ color: 'var(--text-heading)' }}
                  >
                    <RefreshCw
                      className="w-4 h-4 text-[var(--accent-primary-text)] shrink-0"
                      aria-hidden="true"
                    />
                    <span>
                      Revised import for {formatDisplayDate(effectiveTargetDate)}:{' '}
                      {preview.revisionDiff.addedNames.length} added ·{' '}
                      {preview.revisionDiff.retained.length} retained ·{' '}
                      {preview.revisionDiff.removedPending.length} pending unlisted
                    </span>
                  </span>
                  {preview.revisionDiff.protectedCompletedRemovals.length > 0 && (
                    <Badge tone="danger">
                      <ShieldAlert className="w-3.5 h-3.5" aria-hidden="true" />
                      {preview.revisionDiff.protectedCompletedRemovals.length} completed protected
                    </Badge>
                  )}
                </div>

                {preview.revisionDiff.removedPending.length > 0 && (
                  <label
                    className="flex items-start gap-2.5 text-sm font-medium cursor-pointer"
                    style={{ color: 'var(--text-body-color)' }}
                  >
                    <input
                      type="checkbox"
                      checked={applyRemovals}
                      onChange={(e) => setApplyRemovals(e.target.checked)}
                      className="w-4 h-4 mt-0.5 rounded"
                    />
                    <span>
                      Remove {preview.revisionDiff.removedPending.length} unlisted pending stops for{' '}
                      {effectiveTargetDate} (completed deliveries remain protected and will not be
                      removed or reset)
                    </span>
                  </label>
                )}
              </div>
            )}

            {/* Preview Category Tabs */}
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Import preview categories">
              {(
                [
                  { id: 'matched', label: `Matched (${preview.matched.length})` },
                  { id: 'new', label: `New (${preview.newKindergartens.length})` },
                  { id: 'issues', label: `Issues (${preview.ambiguousOrInvalid.length})` },
                  { id: 'duplicates', label: `Duplicates (${preview.duplicates.length})` },
                  { id: 'warnings', label: `Route warnings (${preview.routeWarnings.length})` },
                  ...(preview.revisionDiff.hasExistingDeliveries
                    ? [{ id: 'diff', label: 'Revision diff' }]
                    : [])
                ] as { id: PreviewSection; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  role="tab"
                  aria-selected={activeSection === tab.id}
                  type="button"
                  onClick={() => setActiveSection(tab.id)}
                  className={`px-3 py-1.5 min-h-[36px] rounded-lg text-[13px] font-semibold transition cursor-pointer tabular-nums ${
                    activeSection === tab.id
                      ? 'btn-primary'
                      : 'surface-elevated border border-[var(--border-subtle)] hover:border-[var(--border-strong)]'
                  }`}
                  style={activeSection !== tab.id ? { color: 'var(--text-heading)' } : undefined}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Tab Content */}
            <div className="max-h-[320px] overflow-y-auto rounded-xl border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
              {activeSection === 'matched' &&
                (preview.matched.length === 0 ? (
                  <div className="p-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                    No existing kindergartens matched.
                  </div>
                ) : (
                  preview.matched.map((row) => (
                    <div
                      key={row.rowIndex}
                      className="p-3.5 flex flex-wrap items-start justify-between gap-2 text-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <div
                          className="font-bold flex items-center gap-2 flex-wrap"
                          style={{ color: 'var(--text-heading)' }}
                        >
                          <CheckCircle2
                            className="w-4 h-4 text-[var(--status-success-text)] shrink-0"
                            aria-hidden="true"
                          />
                          <span className="break-words">{row.matchedKindergartenName || row.name}</span>
                          {row.routeName ? (
                            <Badge tone="info">{row.routeName}</Badge>
                          ) : (
                            <Badge tone="danger">No route</Badge>
                          )}
                          {row.routeName && !row.assignedDriverName && (
                            <Badge tone="warning">Route has no driver</Badge>
                          )}
                          {row.assignedDriverName && (
                            <Badge tone="success">Driver: {row.assignedDriverName}</Badge>
                          )}
                        </div>
                        <p className="text-xs mt-1 break-words" style={{ color: 'var(--text-muted)' }}>
                          {row.address}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                        <Badge tone="neutral">{row.normalizedTime}</Badge>
                        <Badge tone="neutral">{row.total} units</Badge>
                      </div>
                    </div>
                  ))
                ))}

              {activeSection === 'new' &&
                (preview.newKindergartens.length === 0 ? (
                  <div className="p-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                    No new kindergartens to create.
                  </div>
                ) : (
                  preview.newKindergartens.map((row) => (
                    <div
                      key={row.rowIndex}
                      className="p-3.5 bg-[var(--status-warning-soft)]/50 flex flex-wrap items-start justify-between gap-2 text-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <div
                          className="font-bold flex items-center gap-2 flex-wrap"
                          style={{ color: 'var(--text-heading)' }}
                        >
                          <PlusCircle
                            className="w-4 h-4 text-[var(--accent-primary-text)] shrink-0"
                            aria-hidden="true"
                          />
                          <span className="break-words">{row.name}</span>
                          <Badge tone="warning">New · No route</Badge>
                          <Badge tone="neutral">No coordinates</Badge>
                        </div>
                        <p className="text-xs mt-1 break-words" style={{ color: 'var(--text-muted)' }}>
                          {row.address} {row.contact ? `· Phone: ${row.contact}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                        <Badge tone="neutral">{row.normalizedTime}</Badge>
                        <Badge tone="neutral">{row.total} units</Badge>
                      </div>
                    </div>
                  ))
                ))}

              {activeSection === 'issues' &&
                (preview.ambiguousOrInvalid.length === 0 ? (
                  <div className="p-6 text-center text-sm text-[var(--status-success-text)] font-semibold">
                    No ambiguous or invalid rows.
                  </div>
                ) : (
                  preview.ambiguousOrInvalid.map((row) => {
                    const res = resolutions[row.rowIndex];
                    return (
                      <div
                        key={row.rowIndex}
                        className="p-4 space-y-3 bg-[var(--status-danger-soft)]/60 text-sm"
                      >
                        <div>
                          <div
                            className="font-bold flex items-center gap-2 flex-wrap"
                            style={{ color: 'var(--text-heading)' }}
                          >
                            <Badge tone="danger">{row.status}</Badge>
                            <span>
                              Row #{row.rowIndex}: {row.name || '(Missing name)'}
                            </span>
                          </div>
                          <p className="text-[var(--status-danger-text)] text-xs font-semibold mt-1">
                            {row.issues.join(' · ')}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <select
                            aria-label={`Resolution action for row ${row.rowIndex}`}
                            value={res?.action || ''}
                            onChange={(e) => {
                              const action = e.target.value as RowResolutionRequest['action'];
                              if (!action) return;
                              updateResolution(row, { action });
                            }}
                            className="input-field px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold"
                          >
                            <option value="">Choose resolution...</option>
                            <option value="MatchExisting">Match existing kindergarten</option>
                            <option value="CreateNew">Create as new kindergarten</option>
                            <option value="Skip">Skip this row</option>
                          </select>

                          {res?.action === 'MatchExisting' && (
                            <select
                              aria-label={`Target kindergarten for row ${row.rowIndex}`}
                              value={res.targetKindergartenId ?? ''}
                              onChange={(e) =>
                                updateResolution(row, {
                                  targetKindergartenId: e.target.value
                                    ? Number(e.target.value)
                                    : null
                                })
                              }
                              className="input-field px-3 py-1.5 min-h-[36px] rounded-lg text-xs font-semibold max-w-[280px]"
                            >
                              <option value="">Select kindergarten...</option>
                              {row.candidates.map((c) => (
                                <option key={`cand-${c.kindergartenId}`} value={c.kindergartenId}>
                                  ★ {c.name} ({c.reason})
                                </option>
                              ))}
                              {allKindergartens.map((k) => (
                                <option key={k.id} value={k.id}>
                                  {k.name}
                                </option>
                              ))}
                            </select>
                          )}

                          {(res?.action === 'CreateNew' || res?.action === 'MatchExisting') && (
                            <>
                              {res.action === 'CreateNew' && (
                                <input
                                  type="text"
                                  aria-label={`Corrected address for row ${row.rowIndex}`}
                                  placeholder="Address"
                                  value={res.correctedAddress ?? row.address}
                                  onChange={(e) =>
                                    updateResolution(row, { correctedAddress: e.target.value })
                                  }
                                  className="input-field px-2.5 py-1.5 min-h-[36px] rounded-lg text-xs"
                                />
                              )}
                              <input
                                type="text"
                                aria-label={`Corrected delivery time for row ${row.rowIndex}`}
                                placeholder="HH:mm"
                                value={res.correctedTime ?? row.normalizedTime ?? row.rawTime}
                                onChange={(e) =>
                                  updateResolution(row, { correctedTime: e.target.value })
                                }
                                className="input-field px-2.5 py-1.5 min-h-[36px] rounded-lg text-xs w-24 tabular-nums"
                              />
                              <input
                                type="number"
                                min={1}
                                aria-label={`Corrected units for row ${row.rowIndex}`}
                                placeholder="Units"
                                value={res.correctedTotal ?? row.total ?? ''}
                                onChange={(e) =>
                                  updateResolution(row, {
                                    correctedTotal: e.target.value ? Number(e.target.value) : null
                                  })
                                }
                                className="input-field px-2.5 py-1.5 min-h-[36px] rounded-lg text-xs w-24 tabular-nums"
                              />
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })
                ))}

              {activeSection === 'duplicates' &&
                (preview.duplicates.length === 0 ? (
                  <div className="p-6 text-center text-sm" style={{ color: 'var(--text-muted)' }}>
                    No duplicate rows detected in this PDF.
                  </div>
                ) : (
                  preview.duplicates.map((row) => (
                    <div key={row.rowIndex} className="p-3.5 text-sm space-y-1">
                      <div className="font-bold" style={{ color: 'var(--text-heading)' }}>
                        Row #{row.rowIndex}: {row.name} (Page {row.pageNumber})
                      </div>
                      <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                        {row.issues.join(' · ')}
                      </p>
                    </div>
                  ))
                ))}

              {activeSection === 'warnings' &&
                (preview.routeWarnings.length === 0 ? (
                  <div className="p-6 text-center text-sm text-[var(--status-success-text)] font-semibold">
                    All scheduled kindergartens have routes and assigned drivers for{' '}
                    {formatDisplayDate(effectiveTargetDate)}.
                  </div>
                ) : (
                  preview.routeWarnings.map((w, idx) => (
                    <div key={idx} className="p-3.5 text-sm flex items-start gap-2.5">
                      <Badge
                        tone={w.warningType === 'KindergartenNoRoute' ? 'danger' : 'warning'}
                        className="shrink-0"
                      >
                        {w.warningType === 'KindergartenNoRoute' ? 'No route' : 'No driver'}
                      </Badge>
                      <span className="break-words" style={{ color: 'var(--text-heading)' }}>
                        {w.message}
                      </span>
                    </div>
                  ))
                ))}

              {activeSection === 'diff' && (
                <div className="p-4 space-y-3 text-sm">
                  <div>
                    <p className="font-bold mb-1" style={{ color: 'var(--text-heading)' }}>
                      Added ({preview.revisionDiff.addedNames.length})
                    </p>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {preview.revisionDiff.addedNames.length > 0
                        ? preview.revisionDiff.addedNames.join(', ')
                        : 'None'}
                    </p>
                  </div>
                  <div>
                    <p className="font-bold mb-1" style={{ color: 'var(--text-heading)' }}>
                      Retained ({preview.revisionDiff.retained.length}) — delivery status preserved
                    </p>
                    <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                      {preview.revisionDiff.retained.length > 0
                        ? preview.revisionDiff.retained
                            .map(
                              (r) =>
                                `${r.kindergartenName}${r.isDelivered ? ' (Delivered)' : ''}`
                            )
                            .join(', ')
                        : 'None'}
                    </p>
                  </div>
                  {preview.revisionDiff.removedPending.length > 0 && (
                    <div>
                      <p className="font-bold mb-1 text-[var(--status-warning-text)]">
                        Unlisted pending ({preview.revisionDiff.removedPending.length})
                      </p>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        {preview.revisionDiff.removedPending
                          .map((r) => r.kindergartenName)
                          .join(', ')}
                      </p>
                    </div>
                  )}
                  {preview.revisionDiff.protectedCompletedRemovals.length > 0 && (
                    <div>
                      <p className="font-bold mb-1 text-[var(--status-danger-text)]">
                        Protected completed deliveries (
                        {preview.revisionDiff.protectedCompletedRemovals.length})
                      </p>
                      <p className="text-xs leading-relaxed" style={{ color: 'var(--text-muted)' }}>
                        {preview.revisionDiff.protectedCompletedRemovals
                          .map((r) => r.kindergartenName)
                          .join(', ')}
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Footer Actions */}
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-3 border-t border-[var(--border-subtle)]">
          <div className="text-sm font-medium" style={{ color: 'var(--text-muted)' }}>
            {preview?.success && (
              <span>
                Target date:{' '}
                <strong style={{ color: 'var(--text-heading)' }}>
                  {formatDisplayDate(effectiveTargetDate)}
                </strong>
                {unresolvedIssuesCount > 0 &&
                  ` · Resolve ${unresolvedIssuesCount} issue(s) before importing`}
              </span>
            )}
          </div>
          <div className="flex items-center justify-end gap-2.5">
            <Button variant="secondary" onClick={handleClose} disabled={committing}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={committing}
              disabled={!preview?.success || requiresDateChoice || unresolvedIssuesCount > 0}
              onClick={handleCommit}
            >
              {committing ? 'Importing...' : `Confirm & import (${effectiveTargetDate})`}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
