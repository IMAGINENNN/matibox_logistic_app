import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  FileUp,
  PlusCircle,
  RefreshCw,
  ShieldAlert,
  Sparkles,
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

  // Explicit date choice when PDF date differs from selected planning date
  const [chosenDateMode, setChosenDateMode] = useState<'none' | 'pdf' | 'selected'>('none');
  const [applyRemovals, setApplyRemovals] = useState<boolean>(false);

  // Per-row resolutions for ambiguous / invalid rows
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

      // Initialize default section to highlight issues or new kindergartens first if any
      if (res.ambiguousOrInvalid.length > 0) {
        setActiveSection('issues');
      } else if (res.newKindergartens.length > 0) {
        setActiveSection('new');
      } else {
        setActiveSection('matched');
      }

      // If no date mismatch and detectedDate is present, no explicit override choice needed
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
    if (!file || !preview || requiresDateChoice || unresolvedIssuesCount > 0) return;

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
      subtitle="Parses the 'Helios- Oslo-kjøkken' summary table up to TOTALT and previews all changes before saving"
      maxWidthClass="max-w-4xl"
    >
      <div className="space-y-4">
        {/* Upload Picker */}
        <div className="p-4 rounded-2xl surface-elevated border border-dashed border-[var(--border-strong)] flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[var(--accent-primary-vivid)]/15 text-[var(--accent-primary-vivid)] flex items-center justify-center shrink-0">
              <FileUp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-bold truncate" style={{ color: 'var(--text-heading)' }}>
                {file ? file.name : 'Choose a MATiBOX kitchen delivery PDF'}
              </p>
              <p className="text-xs" style={{ color: 'var(--text-muted)' }}>
                Extracts Barnehage, Adr, Kl, and Tot · Ignores individual meal sheets and extra sections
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
              <Upload className="w-4 h-4" />
              {file ? 'Choose Different PDF' : 'Select PDF File'}
            </Button>
          </div>
        </div>

        {/* Parse / Validation Error */}
        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-2xl bg-[var(--status-danger-soft)] border border-[var(--status-danger)]/40 text-[var(--status-danger)] text-xs sm:text-sm font-semibold flex items-start gap-2.5"
          >
            <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Preview Content */}
        {preview && preview.success && (
          <div className="space-y-4">
            {/* Summary Strip */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-3 rounded-xl surface-elevated border border-[var(--border-subtle)]">
                <span className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                  Detected PDF Date
                </span>
                <div className="text-sm font-bold mt-0.5 flex items-center gap-1.5 tabular-nums" style={{ color: 'var(--text-heading)' }}>
                  <Calendar className="w-3.5 h-3.5 text-[var(--accent-primary-vivid)]" />
                  {preview.detectedDate || 'Not detected'}
                </div>
              </div>

              <div className="p-3 rounded-xl surface-elevated border border-[var(--border-subtle)]">
                <span className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                  Matched / New
                </span>
                <div className="text-sm font-bold mt-0.5 tabular-nums" style={{ color: 'var(--text-heading)' }}>
                  {preview.matched.length} matched · {preview.newKindergartens.length} new
                </div>
              </div>

              <div className="p-3 rounded-xl surface-elevated border border-[var(--border-subtle)]">
                <span className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                  TOTALT Units
                </span>
                <div className="text-sm font-bold mt-0.5 tabular-nums" style={{ color: 'var(--text-heading)' }}>
                  {preview.parsedTotaltSum}
                  {preview.reportedTotaltSum != null && (
                    <span className="text-xs font-medium opacity-70">
                      {' '}
                      / PDF {preview.reportedTotaltSum}
                    </span>
                  )}
                </div>
              </div>

              <div className="p-3 rounded-xl surface-elevated border border-[var(--border-subtle)]">
                <span className="text-[11px] font-semibold" style={{ color: 'var(--text-muted)' }}>
                  Attention Required
                </span>
                <div className="text-sm font-bold mt-0.5 tabular-nums" style={{ color: preview.ambiguousOrInvalid.length > 0 ? 'var(--status-danger)' : 'var(--status-success)' }}>
                  {preview.ambiguousOrInvalid.length} issues · {preview.duplicates.length} dupes
                </div>
              </div>
            </div>

            {/* Explicit Date Mismatch Guard */}
            {(!preview.detectedDate || preview.detectedDate !== selectedDate) && (
              <div className="p-4 rounded-2xl bg-[var(--status-warning-soft)] border border-[var(--status-warning)]/45 space-y-3">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 text-[var(--status-warning)] shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs sm:text-sm">
                    <p className="font-bold" style={{ color: 'var(--text-heading)' }}>
                      {preview.detectedDate
                        ? `Delivery Date Mismatch: PDF says ${preview.detectedDate}, but selected planning date is ${selectedDate}`
                        : `Could not detect a delivery date from the PDF summary heading`}
                    </p>
                    <p style={{ color: 'var(--text-body-color)' }}>
                      To avoid treating an old PDF as today&apos;s delivery list, choose explicitly which date to import into:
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
                      <Calendar className="w-3.5 h-3.5" />
                      Use PDF Date ({preview.detectedDate})
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant={chosenDateMode === 'selected' ? 'primary' : 'secondary'}
                    size="sm"
                    onClick={() => handleSelectDateChoice('selected')}
                  >
                    <Calendar className="w-3.5 h-3.5" />
                    Import into Selected Date ({selectedDate})
                  </Button>
                </div>
              </div>
            )}

            {/* Parser Warnings */}
            {preview.warnings.length > 0 && (
              <div className="p-3 rounded-xl bg-[var(--status-warning-soft)] border border-[var(--status-warning)]/30 text-xs font-medium space-y-1">
                {preview.warnings.map((w, idx) => (
                  <p key={idx} style={{ color: 'var(--text-heading)' }}>
                    • {w}
                  </p>
                ))}
              </div>
            )}

            {/* Revision Diff Banner (when target date already has deliveries) */}
            {preview.revisionDiff.hasExistingDeliveries && (
              <div className="p-3.5 rounded-2xl surface-elevated border border-[var(--border-strong)] space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-bold flex items-center gap-1.5" style={{ color: 'var(--text-heading)' }}>
                    <RefreshCw className="w-3.5 h-3.5 text-[var(--accent-primary-vivid)]" />
                    Revised Import for {effectiveTargetDate}: {preview.revisionDiff.addedNames.length} added · {preview.revisionDiff.retained.length} retained · {preview.revisionDiff.removedPending.length} pending removed
                  </span>
                  {preview.revisionDiff.protectedCompletedRemovals.length > 0 && (
                    <Badge tone="danger">
                      <ShieldAlert className="w-3 h-3" />
                      {preview.revisionDiff.protectedCompletedRemovals.length} completed stops protected
                    </Badge>
                  )}
                </div>

                {preview.revisionDiff.removedPending.length > 0 && (
                  <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer" style={{ color: 'var(--text-body-color)' }}>
                    <input
                      type="checkbox"
                      checked={applyRemovals}
                      onChange={(e) => setApplyRemovals(e.target.checked)}
                    />
                    Remove {preview.revisionDiff.removedPending.length} unlisted pending stops for {effectiveTargetDate} (completed deliveries remain protected and will not be removed or reset)
                  </label>
                )}
              </div>
            )}

            {/* Preview Category Tabs */}
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'matched', label: `Matched (${preview.matched.length})` },
                  { id: 'new', label: `New Kindergartens (${preview.newKindergartens.length})` },
                  { id: 'issues', label: `Ambiguous / Invalid (${preview.ambiguousOrInvalid.length})` },
                  { id: 'duplicates', label: `Duplicates (${preview.duplicates.length})` },
                  { id: 'warnings', label: `Route Warnings (${preview.routeWarnings.length})` },
                  ...(preview.revisionDiff.hasExistingDeliveries
                    ? [{ id: 'diff', label: 'Revision Changes' }]
                    : [])
                ] as { id: PreviewSection; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSection(tab.id)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition cursor-pointer ${
                    activeSection === tab.id
                      ? 'btn-primary'
                      : 'surface-elevated border border-[var(--border-subtle)] hover:border-[var(--accent-primary)]/50'
                  }`}
                  style={activeSection !== tab.id ? { color: 'var(--text-heading)' } : undefined}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Tab Content */}
            <div className="max-h-[300px] overflow-y-auto rounded-2xl border border-[var(--border-subtle)] divide-y divide-[var(--border-subtle)]">
              {activeSection === 'matched' &&
                (preview.matched.length === 0 ? (
                  <div className="p-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                    No existing kindergartens matched.
                  </div>
                ) : (
                  preview.matched.map((row) => (
                    <div key={row.rowIndex} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold flex items-center gap-1.5 flex-wrap" style={{ color: 'var(--text-heading)' }}>
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--status-success)] shrink-0" />
                          <span>{row.matchedKindergartenName || row.name}</span>
                          {row.routeName ? (
                            <Badge tone="info">Route: {row.routeName}</Badge>
                          ) : (
                            <Badge tone="warning">Not assigned to a route</Badge>
                          )}
                          {row.routeName && !row.assignedDriverName && (
                            <Badge tone="warning">Route has no driver</Badge>
                          )}
                          {row.assignedDriverName && (
                            <Badge tone="success">Driver: {row.assignedDriverName}</Badge>
                          )}
                        </div>
                        <p className="mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {row.address}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                        <Badge tone="warning">{row.normalizedTime}</Badge>
                        <Badge tone="neutral">Tot: {row.total}</Badge>
                      </div>
                    </div>
                  ))
                ))}

              {activeSection === 'new' &&
                (preview.newKindergartens.length === 0 ? (
                  <div className="p-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                    No new kindergartens to create.
                  </div>
                ) : (
                  preview.newKindergartens.map((row) => (
                    <div key={row.rowIndex} className="p-3 bg-[var(--status-warning-soft)]/25 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0">
                        <div className="font-bold flex items-center gap-1.5 flex-wrap" style={{ color: 'var(--text-heading)' }}>
                          <PlusCircle className="w-3.5 h-3.5 text-[var(--accent-primary-vivid)] shrink-0" />
                          <span>{row.name}</span>
                          <Badge tone="warning">Not assigned to a route</Badge>
                          <Badge tone="neutral">No coordinates</Badge>
                        </div>
                        <p className="mt-0.5" style={{ color: 'var(--text-muted)' }}>
                          {row.address} {row.contact ? `· Tlf: ${row.contact}` : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                        <Badge tone="warning">{row.normalizedTime}</Badge>
                        <Badge tone="neutral">Tot: {row.total}</Badge>
                      </div>
                    </div>
                  ))
                ))}

              {activeSection === 'issues' &&
                (preview.ambiguousOrInvalid.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[var(--status-success)] font-semibold">
                    No ambiguous or invalid rows!
                  </div>
                ) : (
                  preview.ambiguousOrInvalid.map((row) => {
                    const res = resolutions[row.rowIndex];
                    return (
                      <div key={row.rowIndex} className="p-3.5 space-y-2.5 bg-[var(--status-danger-soft)]/25 text-xs">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="font-bold flex items-center gap-1.5 flex-wrap" style={{ color: 'var(--text-heading)' }}>
                              <Badge tone="danger">{row.status}</Badge>
                              <span>Row #{row.rowIndex}: {row.name || '(Missing name)'}</span>
                            </div>
                            <p className="text-[var(--status-danger)] font-medium mt-0.5">
                              {row.issues.join(' · ')}
                            </p>
                          </div>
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
                            className="input-field px-2.5 py-1.5 rounded-lg text-xs font-semibold"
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
                                  targetKindergartenId: e.target.value ? Number(e.target.value) : null
                                })
                              }
                              className="input-field px-2.5 py-1.5 rounded-lg text-xs font-semibold max-w-[260px]"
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
                                  placeholder="Address"
                                  value={res.correctedAddress ?? row.address}
                                  onChange={(e) => updateResolution(row, { correctedAddress: e.target.value })}
                                  className="input-field px-2 py-1.5 rounded-lg text-xs"
                                />
                              )}
                              <input
                                type="text"
                                placeholder="HH:mm"
                                value={res.correctedTime ?? row.normalizedTime ?? row.rawTime}
                                onChange={(e) => updateResolution(row, { correctedTime: e.target.value })}
                                className="input-field px-2 py-1.5 rounded-lg text-xs w-20 tabular-nums"
                              />
                              <input
                                type="number"
                                min={1}
                                placeholder="Tot"
                                value={res.correctedTotal ?? row.total ?? ''}
                                onChange={(e) =>
                                  updateResolution(row, {
                                    correctedTotal: e.target.value ? Number(e.target.value) : null
                                  })
                                }
                                className="input-field px-2 py-1.5 rounded-lg text-xs w-20 tabular-nums"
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
                  <div className="p-6 text-center text-xs" style={{ color: 'var(--text-muted)' }}>
                    No duplicate rows detected in this PDF.
                  </div>
                ) : (
                  preview.duplicates.map((row) => (
                    <div key={row.rowIndex} className="p-3 text-xs space-y-0.5">
                      <div className="font-bold" style={{ color: 'var(--text-heading)' }}>
                        Row #{row.rowIndex}: {row.name} (Page {row.pageNumber})
                      </div>
                      <p style={{ color: 'var(--text-muted)' }}>{row.issues.join(' · ')}</p>
                    </div>
                  ))
                ))}

              {activeSection === 'warnings' &&
                (preview.routeWarnings.length === 0 ? (
                  <div className="p-6 text-center text-xs text-[var(--status-success)] font-semibold">
                    All scheduled kindergartens have routes and assigned drivers for {effectiveTargetDate}!
                  </div>
                ) : (
                  preview.routeWarnings.map((w, idx) => (
                    <div key={idx} className="p-3 text-xs flex items-center gap-2">
                      <Badge tone={w.warningType === 'KindergartenNoRoute' ? 'warning' : 'info'}>
                        {w.warningType === 'KindergartenNoRoute' ? 'No Route' : 'No Driver'}
                      </Badge>
                      <span style={{ color: 'var(--text-heading)' }}>{w.message}</span>
                    </div>
                  ))
                ))}

              {activeSection === 'diff' && (
                <div className="p-3.5 space-y-3 text-xs">
                  <div>
                    <p className="font-bold mb-1" style={{ color: 'var(--text-heading)' }}>
                      Added ({preview.revisionDiff.addedNames.length})
                    </p>
                    <p style={{ color: 'var(--text-muted)' }}>
                      {preview.revisionDiff.addedNames.length > 0
                        ? preview.revisionDiff.addedNames.join(', ')
                        : 'None'}
                    </p>
                  </div>
                  <div>
                    <p className="font-bold mb-1" style={{ color: 'var(--text-heading)' }}>
                      Retained ({preview.revisionDiff.retained.length}) — delivery status preserved
                    </p>
                    <p style={{ color: 'var(--text-muted)' }}>
                      {preview.revisionDiff.retained.length > 0
                        ? preview.revisionDiff.retained
                            .map((r) => `${r.kindergartenName}${r.isDelivered ? ' (Delivered)' : ''}`)
                            .join(', ')
                        : 'None'}
                    </p>
                  </div>
                  {preview.revisionDiff.removedPending.length > 0 && (
                    <div>
                      <p className="font-bold mb-1 text-[var(--status-warning)]">
                        Unlisted Pending ({preview.revisionDiff.removedPending.length})
                      </p>
                      <p style={{ color: 'var(--text-muted)' }}>
                        {preview.revisionDiff.removedPending.map((r) => r.kindergartenName).join(', ')}
                      </p>
                    </div>
                  )}
                  {preview.revisionDiff.protectedCompletedRemovals.length > 0 && (
                    <div>
                      <p className="font-bold mb-1 text-[var(--status-danger)]">
                        Protected Completed Deliveries ({preview.revisionDiff.protectedCompletedRemovals.length})
                      </p>
                      <p style={{ color: 'var(--text-muted)' }}>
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
        <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center justify-between gap-2 pt-3 border-t border-[var(--border-subtle)]">
          <div className="text-xs font-medium" style={{ color: 'var(--text-muted)' }}>
            {preview?.success && (
              <span>
                Target date: <strong style={{ color: 'var(--text-heading)' }}>{effectiveTargetDate}</strong>
                {unresolvedIssuesCount > 0 && ` · Resolve ${unresolvedIssuesCount} issue(s) to commit`}
              </span>
            )}
          </div>
          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" onClick={handleClose} disabled={committing}>
              Cancel
            </Button>
            <Button
              variant="primary"
              loading={committing}
              disabled={!preview?.success || requiresDateChoice || unresolvedIssuesCount > 0}
              onClick={handleCommit}
            >
              <Sparkles className="w-4 h-4" />
              Confirm & Import ({effectiveTargetDate})
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
};
