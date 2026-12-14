import { Alert, Button, Checkbox, CheckboxGroup, DatePicker, Modal, ModalActions, ModalBody, Radio, RadioGroup, Search, Select, SelectOption, TextArea, TextField, ViewState } from '@meetingat10/design-system/react'
import { parseDate } from '@internationalized/date'
import { useQuery } from '@tanstack/react-query'
import { useState, type ChangeEvent } from 'react'

import { completeRequestUpload, removeRequestUpload, requestFilePath, sendMaterialFile, startRequestUpload, type RequestFileInfo } from '@/lib/api'

import { formatDate } from '@/lib/format'
import { keepFilteredPage, pageQuery } from '@/lib/queries'
import { Empty, Kpi, Kpis, PageHeader, Panel, StatusChip, type Tone } from '@/components/app/page-shell'
import { PagedList } from '@/components/app/paging'
import { PageLoading } from '@/components/app/skeleton-page'
import { fieldError, fileSize, formError, items, object, text, texts, useFilters, useServiceAction, type Item } from '@/components/app/service-kit'
import './services.css'

// Request Forms (proposal, Phase 5, 9 December 2026): filing requests (P61), the approvers' queue (P62), and setting up
// request types (P63). The shipped request types are samples until the college confirms its real forms.

function usePage(pageId: string) {
  const filters = useFilters()
  return useQuery({ ...pageQuery(pageId, undefined, filters.raw), placeholderData: (previous, previousQuery) => keepFilteredPage(previousQuery?.queryKey, pageId) ? previous : undefined })
}

function Dialog({ title, confirm, disabled, pending, error, onSubmit, onClose, children }: { title: string; confirm: string; disabled?: boolean; pending: boolean; error: unknown; onSubmit: () => void; onClose: () => void; children: React.ReactNode }) {
  return (
    <Modal title={title} isOpen onOpenChange={(open) => { if (!open) onClose() }}>
      <ModalBody>
        {children}
        {formError(error) && <Alert tone="danger" title="Not done">{formError(error)}</Alert>}
      </ModalBody>
      <ModalActions>
        <Button variant="secondary" onPress={onClose}>Cancel</Button>
        <Button loading={pending} isDisabled={disabled} onPress={onSubmit}>{confirm}</Button>
      </ModalActions>
    </Modal>
  )
}

function Loaded({ pageId, title, children }: { pageId: string; title: string; children: (data: Item) => React.ReactNode }) {
  const page = usePage(pageId)
  if (page.isPending) return <PageLoading title={title} />
  if (page.isError) return <ViewState kind="error" title={`${title} didn't load`} description={page.error.message} actions={<Button variant="secondary" onPress={() => void page.refetch()}>Try again</Button>} />
  return <>{children(page.data.data)}</>
}

export const statusLabel: Record<string, string> = { submitted: 'Submitted', underReview: 'Under review', needsRevision: 'Needs revision', approved: 'Approved', rejected: 'Rejected', completed: 'Completed', withdrawn: 'Withdrawn' }
const statusTone: Record<string, Tone> = { submitted: 'info', underReview: 'info', needsRevision: 'warn', approved: 'ok', rejected: 'danger', completed: 'ok', withdrawn: 'neutral' }
const Status = ({ status }: { status: unknown }) => <StatusChip tone={statusTone[text(status)] ?? 'neutral'}>{statusLabel[text(status)] ?? text(status)}</StatusChip>
const chain = (labels: string[]) => labels.join(' → ')

/** The form's questions, filled in: a value, a choice, a date or a number for each. */
function FormFields({ fields, answers, onChange, error }: { fields: Item[]; answers: Record<string, string>; onChange: (key: string, value: string) => void; error: unknown }) {
  return (
    <>
      {fields.map((field) => {
        const key = text(field.key)
        const label = text(field.label)
        const err = fieldError(error, `answers.${key}`)
        const common = { label, description: text(field.help) || undefined, isRequired: field.required === true, isInvalid: !!err, errorMessage: err }
        const value = answers[key] ?? ''
        const set = (next: string) => onChange(key, next)
        if (field.kind === 'choice') {
          const options = texts(field.options)
          return options.length <= 4
            ? <RadioGroup key={key} {...common} value={value} onChange={set}>{options.map((o) => <Radio key={o} value={o}>{o}</Radio>)}</RadioGroup>
            : <Select key={key} {...common} selectedKey={value || null} onSelectionChange={(k) => set(k == null ? '' : String(k))}>{options.map((o) => <SelectOption id={o} key={o}>{o}</SelectOption>)}</Select>
        }
        if (field.kind === 'date') return <DatePicker key={key} {...common} defaultValue={/^\d{4}-\d{2}-\d{2}$/.test(value) ? parseDate(value) : undefined} onChange={(d) => set(d?.toString() ?? '')} />
        if (field.kind === 'longText') return <TextArea key={key} {...common} value={value} onChange={set} maxLength={2000} />
        return <TextField key={key} {...common} value={value} onChange={set} maxLength={field.kind === 'number' ? 10 : 200} inputMode={field.kind === 'number' ? 'decimal' : undefined} />
      })}
    </>
  )
}

const maxFiles = 5
/** The files on a request being filed or revised: upload (PDF or pictures, 10 MB each, up to five) and remove. */
function Attachments({ files, setFiles, required, hint, attachedIds, onBusy, error }: { files: RequestFileInfo[]; setFiles: (update: (files: RequestFileInfo[]) => RequestFileInfo[]) => void; required: boolean; hint: string; attachedIds: string[]; onBusy: (busy: boolean) => void; error?: string }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBusy(true); onBusy(true); setProblem('')
    try {
      const started = await startRequestUpload({ fileName: file.name, contentType: file.type || 'application/octet-stream', size: file.size })
      await sendMaterialFile(started.record.upload, file)
      const done = await completeRequestUpload(started.record.file.id)
      setFiles((list) => [...list, done.record])
    } catch (caught) {
      const fields = (caught as { fields?: { message: string }[] }).fields
      setProblem(fields?.map((f) => f.message).join(' ') || (caught instanceof Error ? caught.message : 'The file was not uploaded.'))
    } finally { setBusy(false); onBusy(false) }
  }
  const remove = (file: RequestFileInfo) => {
    setFiles((list) => list.filter((f) => f.id !== file.id))
    // A file already on the request leaves when the revision is sent; a new upload is removed now.
    if (!attachedIds.includes(file.id)) void removeRequestUpload(file.id).catch(() => undefined)
  }
  return (
    <div className="sv-upload">
      <p className="sv-file__label">Files{required ? ' (required)' : ' (optional)'}</p>
      {hint && <p className="sv-hint">{hint}</p>}
      {files.length > 0 && <ul className="sv-attachments">{files.map((f) => (
        <li key={f.id}><span>{f.fileName} <span className="sv-hint">{fileSize(f.size)}</span></span><Button size="sm" variant="secondary" onPress={() => remove(f)} aria-label={`Remove ${f.fileName}`}>Remove</Button></li>))}</ul>}
      {files.length < maxFiles && (
        <label className="sv-file">
          <span className="sv-file__label">{busy ? 'Uploading…' : 'Attach a file'}</span>
          <input type="file" accept="application/pdf,.pdf,image/png,image/jpeg,image/webp" disabled={busy} onChange={(event) => void choose(event)} />
          <span className="sv-hint">PDF, PNG, JPEG or WebP, up to 10 MB each, at most {maxFiles} files.</span>
        </label>
      )}
      {(problem || error) && <p className="sv-error">{problem || error}</p>}
    </div>
  )
}

/** Files a new request, or resubmits one returned for revision with its answers prefilled. */
function FileDialog({ type, request, onClose }: { type?: Item; request?: Item; onClose: () => void }) {
  const action = useServiceAction('P61')
  const fields = items(request ? request.fields : type?.fields)
  const saved = object(request?.answers)
  const [answers, setAnswers] = useState<Record<string, string>>(() => Object.fromEntries(fields.map((f) => [text(f.key), text(saved[text(f.key)])])))
  const filters = useFilters()
  const mode = text(request ? request.attachments : type?.attachments, 'optional')
  const attached = items(request?.files) as unknown as RequestFileInfo[]
  const [files, setFiles] = useState<RequestFileInfo[]>(attached)
  const [uploading, setUploading] = useState(false)
  // Files uploaded in this dialog but not sent: removed on cancel, so they do not wait for the daily clear-out.
  const fresh = files.filter((f) => !attached.some((a) => a.id === f.id))
  const close = () => { for (const f of fresh) void removeRequestUpload(f.id).catch(() => undefined); onClose() }
  const fileIds = files.map((f) => f.id)
  const submit = () => request
    ? action.mutate({ action: 'resubmitRequest', recordId: text(request.id), payload: { answers, fileIds } }, { onSuccess: onClose })
    : action.mutate({ action: 'submitRequest', payload: { typeId: text(type?.id), answers, fileIds } }, { onSuccess: (result) => { onClose(); const id = text(object(result.record).id); if (id) filters.set('id', id) } })
  return (
    <Dialog title={request ? `Revise: ${text(request.typeName)}` : text(type?.name)} confirm={request ? 'Send back for review' : 'Submit request'} disabled={uploading} pending={action.isPending} error={action.error} onSubmit={submit} onClose={close}>
      {type && <p className="sv-hint">{text(type.description)} Approved by: {chain(texts(type.stepLabels))}.</p>}
      <FormFields fields={fields} answers={answers} onChange={(key, value) => setAnswers((a) => ({ ...a, [key]: value }))} error={action.error} />
      {mode !== 'none' && <Attachments files={files} setFiles={setFiles} required={mode === 'required'} hint={text(type?.attachmentHint)} attachedIds={attached.map((a) => a.id)} onBusy={setUploading} error={fieldError(action.error, 'fileIds')} />}
    </Dialog>
  )
}

/** What a request asked, step by step who decided, and what happened when. */
function RequestRecord({ record, reviewer }: { record: Item; reviewer: boolean }) {
  const answers = object(record.answers)
  const filer = object(record.filer)
  return (
    <>
      {reviewer && (
        <Panel title="Filed by">
          <p className="sv-row__title">{text(filer.name)}</p>
          <p className="sv-hint">{[text(filer.studentId), text(record.program), text(filer.section), filer.roles && texts(filer.roles).includes('organization') ? 'Student organization' : texts(filer.roles).includes('alumni') ? 'Alumni' : ''].filter(Boolean).join(' · ')}</p>
        </Panel>
      )}
      <Panel title="Answers">
        <dl className="sv-answers-list">{items(record.fields).map((field) => (
          <div key={text(field.key)}>
            <dt>{text(field.label)}</dt>
            <dd>{field.kind === 'date' && text(answers[text(field.key)]) ? formatDate(text(answers[text(field.key)])) : text(answers[text(field.key)]) || 'No answer'}</dd>
          </div>))}</dl>
      </Panel>
      {items(record.files).length > 0 && (
        <Panel title="Files">
          <ul className="sv-attachments">{items(record.files).map((f) => (
            <li key={text(f.id)}><a href={requestFilePath(text(record.id), text(f.id), true)} target="_blank" rel="noreferrer">{text(f.fileName)}</a> <span className="sv-hint">{fileSize(f.size)}</span></li>))}</ul>
        </Panel>
      )}
      <Panel title="Approval steps">
        <ol className="sv-steps">{items(record.steps).map((step, i) => (
          <li key={i} className={`sv-step${step.current ? ' sv-step--current' : ''}`}>
            <span className="sv-step__label">{i + 1}. {text(step.label)}</span>
            <StatusChip tone={step.status === 'approved' ? 'ok' : step.current ? 'info' : 'neutral'}>{step.status === 'approved' ? 'Approved' : step.current ? 'Waiting' : 'Not yet'}</StatusChip>
            {text(step.by) && <span className="sv-hint">{text(step.by)}{text(step.at) ? `, ${formatDate(text(step.at))}` : ''}</span>}
            {text(step.note) && <p className="sv-hint">"{text(step.note)}"</p>}
          </li>))}</ol>
      </Panel>
      <Panel title="History">
        <ul className="accs-rows">{items(record.history).slice().reverse().map((h, i) => (
          <li key={i} className="accs-row sv-row">
            <p><strong>{text(h.action)}</strong> <span className="sv-hint">by {text(h.by)} · {formatDate(text(h.at))}</span></p>
            {text(h.note) && <p className="sv-hint">{text(h.note)}</p>}
          </li>))}</ul>
      </Panel>
    </>
  )
}

const RequestRows = ({ list, reviewer }: { list: Item[]; reviewer: boolean }) => {
  const filters = useFilters()
  return (
    <ul className="accs-rows">{list.map((r) => (
      <li key={text(r.id)} className="accs-row sv-row sv-row--split">
        <div className="sv-row">
          <p className="sv-row__title">{text(r.typeName)}{reviewer && <span className="sv-hint"> · {text(object(r.filer).name)}</span>}</p>
          <p className="sv-hint">{text(r.id)} · filed {formatDate(text(r.at))}{text(r.waitingFor) ? ` · waiting for ${text(r.waitingFor) === 'You' ? 'you' : text(r.waitingFor)}` : ''}</p>
          <Status status={r.status} />
        </div>
        <div className="sv-actions"><Button size="sm" variant={r.canAct || r.canEdit ? 'primary' : 'secondary'} onPress={() => filters.set('id', text(r.id))}>{r.canAct ? 'Review' : r.canEdit ? 'Revise' : 'Open'}</Button></div>
      </li>))}</ul>
  )
}

// --- P61 Requests ------------------------------------------------------------------------------------------------------

function RequestsScreen({ data }: { data: Item }) {
  const filters = useFilters()
  const action = useServiceAction('P61')
  const [filing, setFiling] = useState<Item | null>(null)
  const [revising, setRevising] = useState(false)
  const [withdrawing, setWithdrawing] = useState(false)
  const [reason, setReason] = useState('')
  const types = items(data.types)
  const requests = items(data.requests)
  const record = data.record ? object(data.record) : null
  if (record) return (
    <div className="accs-stack">
      <PageHeader title={text(record.typeName)} crumbs={[{ label: 'Requests', href: '/requests' }]} description={`${text(record.id)} · filed ${formatDate(text(record.at))}${text(record.waitingFor) ? ` · waiting for ${text(record.waitingFor) === 'You' ? 'you' : text(record.waitingFor)}` : ''}`}
        actions={<div className="sv-actions">
          {record.canEdit === true && <Button onPress={() => setRevising(true)}>Revise and resubmit</Button>}
          {record.canWithdraw === true && <Button variant="secondary" onPress={() => setWithdrawing(true)}>Withdraw</Button>}
        </div>} />
      <div><Status status={record.status} /></div>
      {record.status === 'needsRevision' && <Alert tone="warning" title="Changes needed">{text(items(record.history).at(-1)?.note) || 'Revise your answers and send the request back.'}</Alert>}
      <RequestRecord record={record} reviewer={false} />
      {revising && <FileDialog request={record} onClose={() => setRevising(false)} />}
      {withdrawing && (
        <Dialog title="Withdraw this request?" confirm="Withdraw" pending={action.isPending} error={action.error} onClose={() => setWithdrawing(false)} onSubmit={() => action.mutate({ action: 'withdrawRequest', recordId: text(record.id), reason: reason.trim() || undefined }, { onSuccess: () => setWithdrawing(false) })}>
          <p>The approvers stop reviewing it. You can file a new one later.</p>
          <TextArea label="Reason (optional)" value={reason} onChange={setReason} maxLength={500} />
        </Dialog>
      )}
    </div>
  )
  return (
    <div className="accs-stack">
      <PageHeader title="Requests" description="File a CCS request and follow it through each approver until it is done." />
      <Panel flush title="Your requests" action={<span className="accs-mono">{requests.length}</span>}>
        {requests.length ? <PagedList items={requests} noun="requests" resetKey={filters.raw}>{(shown) => <RequestRows list={shown} reviewer={false} />}</PagedList>
          : <Empty title="No requests yet">Choose a form below to file your first one.</Empty>}
      </Panel>
      <Panel flush title="Forms you can file" action={<span className="accs-mono">{types.length}</span>}>
        {types.length ? <ul className="accs-rows">{types.map((type) => (
          <li key={text(type.id)} className="accs-row sv-row sv-row--split">
            <div className="sv-row">
              <p className="sv-row__title">{text(type.name)}</p>
              <p className="sv-hint">{text(type.description)}</p>
              <p className="sv-hint">Approved by: {chain(texts(type.stepLabels))}</p>
              {type.sample === true && <StatusChip tone="neutral">Sample form</StatusChip>}
            </div>
            <div className="sv-actions"><Button size="sm" onPress={() => setFiling(type)}>Fill in</Button></div>
          </li>))}</ul> : <Empty title="No forms are open to you">The CCS Office opens forms here when they are ready.</Empty>}
      </Panel>
      {filing && <FileDialog type={filing} onClose={() => setFiling(null)} />}
    </div>
  )
}

export function RequestsPage() {
  return <Loaded pageId="P61" title="Requests">{(data) => <RequestsScreen data={data} />}</Loaded>
}

// --- P62 Request queue -------------------------------------------------------------------------------------------------

type Decision = 'approveRequest' | 'returnRequest' | 'rejectRequest' | 'completeRequest'
const decisionCopy: Record<Decision, { title: string; confirm: string; body: string; reason: boolean }> = {
  approveRequest: { title: 'Approve this step?', confirm: 'Approve', body: 'The request moves to the next approver, or is approved if this is the last step.', reason: false },
  returnRequest: { title: 'Return for revision?', confirm: 'Return to the filer', body: 'The filer changes their answers and sends it back to you.', reason: true },
  rejectRequest: { title: 'Reject this request?', confirm: 'Reject', body: 'Rejecting ends the request. The filer can file a new one.', reason: true },
  completeRequest: { title: 'Mark as completed?', confirm: 'Mark completed', body: 'Use this once the CCS Office has done what was asked, for instance forwarded it to the Registrar.', reason: false },
}

function DecisionDialog({ record, decision, onClose }: { record: Item; decision: Decision; onClose: () => void }) {
  const action = useServiceAction('P62')
  const [words, setWords] = useState('')
  const copy = decisionCopy[decision]
  const err = fieldError(action.error, copy.reason ? 'reason' : 'note')
  const submit = () => action.mutate(copy.reason
    ? { action: decision, recordId: text(record.id), reason: words.trim() }
    : { action: decision, recordId: text(record.id), payload: words.trim() ? { note: words.trim() } : {} }, { onSuccess: onClose })
  return (
    <Dialog title={copy.title} confirm={copy.confirm} disabled={copy.reason && words.trim().length < 3} pending={action.isPending} error={action.error} onSubmit={submit} onClose={onClose}>
      <p>{copy.body}</p>
      <TextArea label={copy.reason ? 'Reason, shown to the filer' : 'Note (optional)'} isRequired={copy.reason} value={words} onChange={setWords} maxLength={500} isInvalid={!!err} errorMessage={err} />
    </Dialog>
  )
}

function QueueScreen({ data }: { data: Item }) {
  const filters = useFilters()
  const [deciding, setDeciding] = useState<Decision | null>(null)
  const waiting = items(data.waiting)
  const requests = items(data.requests)
  const stats = object(data.stats)
  const record = data.record ? object(data.record) : null
  if (record) return (
    <div className="accs-stack">
      <PageHeader title={text(record.typeName)} crumbs={[{ label: 'Request queue', href: '/requests/queue' }]} description={`${text(record.id)} · filed ${formatDate(text(record.at))}${text(record.waitingFor) ? ` · waiting for ${text(record.waitingFor)}` : ''}`}
        actions={<div className="sv-actions">
          {record.canAct === true && <>
            <Button onPress={() => setDeciding('approveRequest')}>Approve</Button>
            <Button variant="secondary" onPress={() => setDeciding('returnRequest')}>Return for revision</Button>
            <Button variant="secondary" onPress={() => setDeciding('rejectRequest')}>Reject</Button>
          </>}
          {record.canComplete === true && <Button onPress={() => setDeciding('completeRequest')}>Mark completed</Button>}
        </div>} />
      <div><Status status={record.status} /></div>
      <RequestRecord record={record} reviewer />
      {deciding && <DecisionDialog record={record} decision={deciding} onClose={() => setDeciding(null)} />}
    </div>
  )
  return (
    <div className="accs-stack">
      <PageHeader title="Request queue" description="Requests waiting for your step, and the others you can see. Each request goes through its approvers in order." />
      <Kpis>
        <Kpi label="Waiting for you" value={waiting.length} />
        <Kpi label="Open" value={text(stats.open, '0')} note="Submitted, under review or back with the filer" />
        {data.canComplete === true && <Kpi label="To complete" value={text(stats.toComplete, '0')} note="Approved at every step" />}
      </Kpis>
      <Panel flush title="Waiting for you" action={<span className="accs-mono">{waiting.length}</span>}>
        {waiting.length ? <RequestRows list={waiting} reviewer /> : <Empty title="Nothing waits for you">Requests appear here when they reach your step.</Empty>}
      </Panel>
      <div className="sv-filters">
        <Search label="Search" placeholder="Name, student ID, request" defaultValue={filters.get('q')} onSubmit={(value) => filters.set('q', value.trim())} onClear={() => filters.set('q', '')} />
        <Select label="Status" selectedKey={filters.get('status') || 'all'} onSelectionChange={(key) => filters.set('status', key === 'all' ? '' : String(key))}>
          {[<SelectOption id="all" key="all">All statuses</SelectOption>, ...Object.entries(statusLabel).map(([id, label]) => <SelectOption id={id} key={id}>{label}</SelectOption>)]}
        </Select>
        <Select label="Request" selectedKey={filters.get('type') || 'all'} onSelectionChange={(key) => filters.set('type', key === 'all' ? '' : String(key))}>
          {[<SelectOption id="all" key="all">All requests</SelectOption>, ...items(data.types).map((t) => <SelectOption id={text(t.id)} key={text(t.id)}>{text(t.name)}</SelectOption>)]}
        </Select>
      </div>
      <Panel flush title="Requests you can see" action={<span className="accs-mono">{text(data.total, '0')}</span>}>
        {requests.length ? <PagedList items={requests} noun="requests" resetKey={filters.raw}>{(shown) => <RequestRows list={shown} reviewer />}</PagedList>
          : <Empty title="No request matches">Try another status, request or search.</Empty>}
      </Panel>
    </div>
  )
}

export function RequestQueuePage() {
  return <Loaded pageId="P62" title="Request queue">{(data) => <QueueScreen data={data} />}</Loaded>
}

// --- P63 Request forms -------------------------------------------------------------------------------------------------

type Field = { key: string; label: string; kind: string; options?: string[]; required: boolean; help?: string }
const keyFor = (label: string, taken: string[]) => {
  const words = label.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(Boolean).slice(0, 3)
  const base = (words.map((w, i) => i ? w[0]!.toUpperCase() + w.slice(1) : w).join('') || 'question').replace(/^[^a-z]+/, '') || 'question'
  let key = base.slice(0, 28)
  for (let n = 2; taken.includes(key); n++) key = `${base.slice(0, 26)}${n}`
  return key
}

function TypeDialog({ type, labels, onClose }: { type?: Item; labels: { steps: Record<string, string>; filers: Record<string, string>; kinds: Record<string, string>; attachments: Record<string, string> }; onClose: () => void }) {
  const action = useServiceAction('P63')
  const [name, setName] = useState(text(type?.name))
  const [description, setDescription] = useState(text(type?.description))
  const [filers, setFilers] = useState<string[]>(texts(type?.filers))
  const [steps, setSteps] = useState<string[]>(type ? texts(type.steps) : ['secretary'])
  const [fields, setFields] = useState<Field[]>(() => items(type?.fields) as unknown as Field[])
  const [attachments, setAttachments] = useState(text(type?.attachments, 'optional'))
  const [attachmentHint, setAttachmentHint] = useState(text(type?.attachmentHint))
  const [draft, setDraft] = useState({ label: '', kind: 'text', options: '', help: '', required: true })
  const err = (path: string) => fieldError(action.error, path)
  const unusedSteps = Object.keys(labels.steps).filter((s) => !steps.includes(s))
  const move = (i: number, by: number) => setSteps((list) => { const next = [...list]; const [s] = next.splice(i, 1); next.splice(i + by, 0, s!); return next })
  const optionsOf = (raw: string) => raw.split('\n').map((o) => o.trim()).filter(Boolean)
  const canAdd = draft.label.trim().length >= 2 && (draft.kind !== 'choice' || optionsOf(draft.options).length >= 2)
  const add = () => {
    setFields((list) => [...list, { key: keyFor(draft.label, list.map((f) => f.key)), label: draft.label.trim(), kind: draft.kind, required: draft.required, ...(draft.kind === 'choice' ? { options: optionsOf(draft.options) } : {}), ...(draft.help.trim() ? { help: draft.help.trim() } : {}) }])
    setDraft({ label: '', kind: 'text', options: '', help: '', required: true })
  }
  const submit = () => action.mutate({ action: 'saveRequestType', ...(type ? { recordId: text(type.id) } : {}), payload: { name, description, filers, steps, fields, attachments, ...(attachments !== 'none' && attachmentHint.trim() ? { attachmentHint: attachmentHint.trim() } : {}) } }, { onSuccess: onClose })
  return (
    <Dialog title={type ? 'Edit request type' : 'New request type'} confirm={type ? 'Save' : 'Add request type'} disabled={!name.trim() || !filers.length || !steps.length || !fields.length} pending={action.isPending} error={action.error} onSubmit={submit} onClose={onClose}>
      {type && Number(type.filed) > 0 && <p className="sv-hint">Requests already filed keep the form they were filed with.</p>}
      <TextField label="Name" isRequired value={name} onChange={setName} maxLength={100} isInvalid={!!err('name')} errorMessage={err('name')} />
      <TextArea label="What it is for" isRequired value={description} onChange={setDescription} maxLength={500} isInvalid={!!err('description')} errorMessage={err('description')} />
      <CheckboxGroup label="Who can file it" value={filers} onChange={setFilers} isInvalid={!!err('filers')} errorMessage={err('filers')}>
        {Object.entries(labels.filers).map(([id, label]) => <Checkbox key={id} value={id}>{label}</Checkbox>)}
      </CheckboxGroup>
      <p className="sv-file__label">Approvers, in order</p>
      <ol className="sv-questions">{steps.map((s, i) => (
        <li key={s} className="sv-row sv-row--split">
          <p>{labels.steps[s]}</p>
          <div className="sv-actions">
            <Button size="sm" variant="secondary" isDisabled={i === 0} onPress={() => move(i, -1)} aria-label={`Move ${labels.steps[s]} up`}>Up</Button>
            <Button size="sm" variant="secondary" isDisabled={i === steps.length - 1} onPress={() => move(i, 1)} aria-label={`Move ${labels.steps[s]} down`}>Down</Button>
            <Button size="sm" variant="secondary" isDisabled={steps.length === 1} onPress={() => setSteps((list) => list.filter((x) => x !== s))}>Remove</Button>
          </div>
        </li>))}</ol>
      {err('steps') && <p className="sv-error">{err('steps')}</p>}
      {unusedSteps.length > 0 && (
        <Select label="Add an approver" placeholder="Choose an approver" selectedKey={null} onSelectionChange={(key) => key != null && setSteps((list) => [...list, String(key)])}>
          {unusedSteps.map((s) => <SelectOption id={s} key={s}>{labels.steps[s]}</SelectOption>)}
        </Select>
      )}
      <p className="sv-hint">The adviser and the Program Chair are the filer's own. When a filer has none, the Dean takes that step. Every type ends with the Dean or the CCS Secretary.</p>
      <Select label="Files" selectedKey={attachments} onSelectionChange={(key) => setAttachments(String(key))} isInvalid={!!err('attachments')} errorMessage={err('attachments')}>
        {Object.entries(labels.attachments).map(([id, label]) => <SelectOption id={id} key={id}>{label}</SelectOption>)}
      </Select>
      {attachments !== 'none' && <TextField label="What to attach (optional)" description="Shown to the filer, like: A signed letter from your parent or guardian." value={attachmentHint} onChange={setAttachmentHint} maxLength={200} isInvalid={!!err('attachmentHint')} errorMessage={err('attachmentHint')} />}
      <p className="sv-file__label">Questions</p>
      <ol className="sv-questions">{fields.map((f, i) => (
        <li key={f.key} className="sv-row sv-row--split">
          <div>
            <p>{f.label}{f.required ? '' : ' (optional)'}</p>
            <p className="sv-hint">{labels.kinds[f.kind]}{f.kind === 'choice' ? `: ${(f.options ?? []).join(' · ')}` : ''}</p>
            {(err(`fields.${i}.key`) || err(`fields.${i}.options`) || err(`fields.${i}`)) && <p className="sv-error">{err(`fields.${i}.key`) || err(`fields.${i}.options`) || err(`fields.${i}`)}</p>}
          </div>
          <div className="sv-actions"><Button size="sm" variant="secondary" onPress={() => setFields((list) => list.filter((x) => x.key !== f.key))}>Remove</Button></div>
        </li>))}</ol>
      {err('fields') && <p className="sv-error">{err('fields')}</p>}
      <div className="sv-add-question">
        <TextField label="Add a question" value={draft.label} onChange={(label) => setDraft((d) => ({ ...d, label }))} maxLength={200} />
        <Select label="Answer" selectedKey={draft.kind} onSelectionChange={(key) => setDraft((d) => ({ ...d, kind: String(key) }))}>
          {Object.entries(labels.kinds).map(([id, label]) => <SelectOption id={id} key={id}>{label}</SelectOption>)}
        </Select>
        {draft.kind === 'choice' && <TextArea label="Choices, one per line" value={draft.options} onChange={(options) => setDraft((d) => ({ ...d, options }))} />}
        <TextField label="Hint (optional)" value={draft.help} onChange={(help) => setDraft((d) => ({ ...d, help }))} maxLength={200} />
        <Checkbox isSelected={draft.required} onChange={(required) => setDraft((d) => ({ ...d, required }))}>Required</Checkbox>
        <div className="sv-actions"><Button size="sm" variant="secondary" isDisabled={!canAdd} onPress={add}>Add question</Button></div>
      </div>
    </Dialog>
  )
}

function FormsScreen({ data }: { data: Item }) {
  const action = useServiceAction('P63')
  const [editing, setEditing] = useState<{ type?: Item } | null>(null)
  const [confirming, setConfirming] = useState<{ type: Item; name: 'setRequestTypeActive' | 'deleteRequestType' } | null>(null)
  const types = items(data.types)
  const labels = { steps: object(data.stepLabels) as Record<string, string>, filers: object(data.filerLabels) as Record<string, string>, kinds: object(data.fieldKinds) as Record<string, string>, attachments: object(data.attachmentLabels) as Record<string, string> }
  return (
    <div className="accs-stack">
      <PageHeader title="Request forms" description="The request types students, alumni and organizations can file, and who approves each one. Forms marked Sample are made up until CCS confirms its real forms." actions={<Button onPress={() => setEditing({})}>New request type</Button>} />
      {action.error && !confirming && <Alert tone="danger" title="Not done">{formError(action.error)}</Alert>}
      <Panel flush title="Request types" action={<span className="accs-mono">{types.length}</span>}>
        {types.length ? <ul className="accs-rows">{types.map((type) => (
          <li key={text(type.id)} className="accs-row sv-row sv-row--split">
            <div className="sv-row">
              <p className="sv-row__title">{text(type.name)}</p>
              <p className="sv-hint">{texts(type.filers).map((f) => labels.filers[f]).join(', ')} · {chain(texts(type.stepLabels))} · {items(type.fields).length} questions · {labels.attachments[text(type.attachments)] ?? ''} · {text(type.open, '0')} open, {text(type.filed, '0')} filed</p>
              <div className="sv-actions">
                <StatusChip tone={type.active ? 'ok' : 'neutral'}>{type.active ? 'Open for filing' : 'Closed'}</StatusChip>
                {type.sample === true && <StatusChip tone="info">Sample</StatusChip>}
              </div>
            </div>
            <div className="sv-actions">
              <Button size="sm" variant="secondary" onPress={() => setEditing({ type })}>Edit</Button>
              <Button size="sm" variant="secondary" onPress={() => setConfirming({ type, name: 'setRequestTypeActive' })}>{type.active ? 'Close' : 'Open'}</Button>
              {Number(type.filed) === 0 && <Button size="sm" variant="secondary" onPress={() => setConfirming({ type, name: 'deleteRequestType' })}>Delete</Button>}
            </div>
          </li>))}</ul> : <Empty title="No request types yet">Add one, then open it for filing.</Empty>}
      </Panel>
      {editing && <TypeDialog type={editing.type} labels={labels} onClose={() => setEditing(null)} />}
      {confirming && (() => {
        const { type, name } = confirming
        const closing = name === 'setRequestTypeActive' && type.active === true
        const copy = name === 'deleteRequestType'
          ? { title: `Delete "${text(type.name)}"?`, confirm: 'Delete', body: 'Nobody has filed it, so it is removed for good.' }
          : closing ? { title: `Close "${text(type.name)}"?`, confirm: 'Close form', body: 'Nobody can file it until it is opened again. Requests already filed carry on.' }
          : { title: `Open "${text(type.name)}"?`, confirm: 'Open form', body: `${texts(type.filers).map((f) => labels.filers[f]).join(', ')} can file it from their Requests page.` }
        return <Dialog title={copy.title} confirm={copy.confirm} pending={action.isPending} error={action.error} onClose={() => setConfirming(null)} onSubmit={() => action.mutate({ action: name, recordId: text(type.id), payload: name === 'setRequestTypeActive' ? { active: !closing } : {} }, { onSuccess: () => setConfirming(null) })}><p>{copy.body}</p></Dialog>
      })()}
    </div>
  )
}

export function RequestFormsPage() {
  return <Loaded pageId="P63" title="Request forms">{(data) => <FormsScreen data={data} />}</Loaded>
}
