import { Alert, Button, Checkbox, DatePicker, Modal, ModalActions, ModalBody, Radio, RadioGroup, Search, Select, SelectOption, TextArea, TextField, ViewState } from '@meetingat10/design-system/react'
import { parseDate } from '@internationalized/date'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { campusToday } from '@/lib/campus-date'
import { formatDate } from '@/lib/format'
import { keepFilteredPage, pageQuery } from '@/lib/queries'
import { Empty, Kpi, Kpis, PageHeader, Panel, StatusChip, type Tone } from '@/components/app/page-shell'
import { PagedList } from '@/components/app/paging'
import { PageLoading } from '@/components/app/skeleton-page'
import { fieldError, formError, items, object, text, texts, useFilters, useServiceAction, type Item } from '@/components/app/service-kit'
import './services.css'

// The alumni portal (proposal, Phase 4, 9 December 2026): the alumni directory (P58), the tracer survey (P59), and
// marking graduates (P60), which turns student accounts into alumni accounts.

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

/** Program and batch (or year level) filters, with a search box when a placeholder is given. */
function ProgramBatchFilters({ programs, batches, batchLabel = 'Batch', placeholder }: { programs: string[]; batches: string[]; batchLabel?: string; placeholder?: string }) {
  const filters = useFilters()
  return (
    <div className="sv-filters">
      {placeholder && <Search label="Search" placeholder={placeholder} defaultValue={filters.get('q')} onSubmit={(value) => filters.set('q', value.trim())} onClear={() => filters.set('q', '')} />}
      <Select label="Program" selectedKey={filters.get('program') || 'all'} onSelectionChange={(key) => filters.set('program', key === 'all' ? '' : String(key))}>
        {[<SelectOption id="all" key="all">All programs</SelectOption>, ...programs.map((p) => <SelectOption id={p} key={p}>{p}</SelectOption>)]}
      </Select>
      <Select label={batchLabel} selectedKey={filters.get('year') || 'all'} onSelectionChange={(key) => filters.set('year', key === 'all' ? '' : String(key))}>
        {[<SelectOption id="all" key="all">{batchLabel === 'Batch' ? 'All batches' : 'All year levels'}</SelectOption>, ...batches.map((b) => <SelectOption id={b} key={b}>{batchLabel === 'Batch' ? `Class of ${b}` : `Year ${b}`}</SelectOption>)]}
      </Select>
    </div>
  )
}

const workLine = (entry: Item) => [text(entry.jobTitle) && text(entry.employer) ? `${text(entry.jobTitle)} at ${text(entry.employer)}` : text(entry.jobTitle) || text(entry.employer), text(entry.field), text(entry.location)].filter(Boolean).join(' · ')

// --- P58 Alumni directory ----------------------------------------------------------------------------------------------

function ProfileDialog({ profile, options, onClose }: { profile: Item; options: string[]; onClose: () => void }) {
  const action = useServiceAction('P58')
  const [form, setForm] = useState<Item>(() => ({ employment: text(profile.employment), jobTitle: text(profile.jobTitle), employer: text(profile.employer), field: text(profile.field), location: text(profile.location), headline: text(profile.headline), listed: profile.listed === true, shareEmail: profile.shareEmail === true }))
  const set = (key: string) => (value: unknown) => setForm((current) => ({ ...current, [key]: value }))
  const err = (path: string) => fieldError(action.error, path)
  const field = (key: string, label: string, max: number) => <TextField label={label} value={text(form[key])} onChange={set(key)} maxLength={max} isInvalid={!!err(key)} errorMessage={err(key)} />
  const submit = () => action.mutate({ action: 'saveAlumniProfile', payload: { ...form, employment: text(form.employment) || undefined } }, { onSuccess: onClose })
  return (
    <Dialog title="Your alumni profile" confirm="Save profile" pending={action.isPending} error={action.error} onSubmit={submit} onClose={onClose}>
      <Select label="Work status" selectedKey={text(form.employment) || 'none'} onSelectionChange={(key) => set('employment')(key === 'none' ? '' : String(key))}>
        {[<SelectOption id="none" key="none">Rather not say</SelectOption>, ...options.map((o) => <SelectOption id={o} key={o}>{o}</SelectOption>)]}
      </Select>
      <div className="sv-grid-2">
        {field('jobTitle', 'Job title', 100)}
        {field('employer', 'Company or school', 120)}
        {field('field', 'Field', 80)}
        {field('location', 'Where you are based', 80)}
      </div>
      <TextArea label="A line about you" value={text(form.headline)} onChange={set('headline')} maxLength={200} isInvalid={!!err('headline')} errorMessage={err('headline')} />
      <Checkbox isSelected={form.listed === true} onChange={set('listed')}>List me in the alumni directory</Checkbox>
      <Checkbox isSelected={form.shareEmail === true} isDisabled={form.listed !== true} onChange={set('shareEmail')}>Show my email in the directory</Checkbox>
      <p className="sv-hint">Other alumni and the CCS faculty read the directory. Your answers to the tracer survey are separate and never shown with your name.</p>
    </Dialog>
  )
}

function DirectoryScreen({ data }: { data: Item }) {
  const filters = useFilters()
  const [editing, setEditing] = useState(false)
  const alumni = items(data.alumni)
  const alumnus = 'profile' in data
  const profile = data.profile ? object(data.profile) : null
  return (
    <div className="accs-stack">
      <PageHeader title="Alumni directory" description="CCS graduates who chose to be listed: where they work and what they do now." />
      {alumnus && (profile ? (
        <Panel title="Your profile" action={<Button size="sm" variant="secondary" onPress={() => setEditing(true)}>Edit profile</Button>}>
          <div className="sv-row">
            <p className="sv-row__title">{text(profile.name)} <span className="sv-hint">{text(profile.program)} · Class of {text(profile.batch)}</span></p>
            <p className="sv-hint">{workLine(profile) || text(profile.employment) || 'Add your work or studies so classmates can find you.'}</p>
            <StatusChip tone={profile.listed ? 'ok' : 'neutral'}>{profile.listed ? (profile.shareEmail ? 'Listed, email shown' : 'Listed, email hidden') : 'Not listed in the directory'}</StatusChip>
          </div>
        </Panel>
      ) : <Alert tone="info" title="Your graduation details are not on file yet">Ask your Program Chair or the CCS Secretary to add you as a graduate. Then you can fill in your profile.</Alert>)}
      <ProgramBatchFilters programs={texts(data.programs)} batches={texts(data.batches)} placeholder="Name, job, company, field" />
      <Panel flush title="Alumni" action={<span className="accs-mono">{alumni.length}</span>}>
        {alumni.length ? (
          <PagedList items={alumni} noun="alumni" resetKey={filters.raw}>
            {(shown) => <ul className="accs-rows">{shown.map((entry) => (
              <li key={text(entry.id)} className="accs-row sv-row">
                <p className="sv-row__title">{text(entry.name)} <span className="sv-hint">{text(entry.program)} · Class of {text(entry.batch)}</span></p>
                {text(entry.headline) && <p>{text(entry.headline)}</p>}
                {(workLine(entry) || text(entry.employment)) && <p className="sv-hint">{workLine(entry) || text(entry.employment)}</p>}
                {text(entry.email) && <a className="sv-hint" href={`mailto:${text(entry.email)}`}>{text(entry.email)}</a>}
              </li>))}</ul>}
          </PagedList>
        ) : <Empty title={Number(data.total) ? 'No alumnus matches' : 'Nobody is listed yet'}>{Number(data.total) ? 'Try other words, another program or batch.' : 'Alumni appear here once they choose to be listed.'}</Empty>}
      </Panel>
      {editing && profile && <ProfileDialog profile={profile} options={texts(data.employmentOptions)} onClose={() => setEditing(false)} />}
    </div>
  )
}

export function AlumniDirectoryPage() {
  const page = usePage('P58')
  if (page.isPending) return <PageLoading title="Alumni directory" />
  if (page.isError) return <ViewState kind="error" title="The alumni directory didn't load" description={page.error.message} actions={<Button variant="secondary" onPress={() => void page.refetch()}>Try again</Button>} />
  return <DirectoryScreen data={page.data.data} />
}

// --- P59 Tracer survey -------------------------------------------------------------------------------------------------

const roundTone: Record<string, Tone> = { draft: 'neutral', open: 'ok', closed: 'info' }
const roundLabel: Record<string, string> = { draft: 'Draft', open: 'Open', closed: 'Closed' }
const batchList = (round: Item) => texts(round.batches).map((b) => `Class of ${b}`).join(', ')

function SurveyForm({ round }: { round: Item }) {
  const action = useServiceAction('P59')
  const questions = items(round.questions)
  const saved = object(round.answers)
  const [answers, setAnswers] = useState<Record<string, string>>(() => Object.fromEntries(questions.map((q) => [text(q.id), text(saved[text(q.id)])])))
  const locked = round.answerable !== true
  const err = (id: string) => fieldError(action.error, `answers.${id}`)
  return (
    <Panel title={text(round.title)} action={<StatusChip tone={locked ? 'info' : 'ok'}>{locked ? 'Closed' : `Open until ${formatDate(text(round.closesOn))}`}</StatusChip>}>
      <div className="accs-stack">
        {questions.map((q) => {
          const id = text(q.id)
          const label = `${text(q.label)}${q.required ? '' : ' (optional)'}`
          return q.kind === 'choice'
            ? <RadioGroup key={id} label={label} value={answers[id] ?? ''} isDisabled={locked} onChange={(value) => setAnswers((a) => ({ ...a, [id]: value }))} isInvalid={!!err(id)} errorMessage={err(id)}>
                {texts(q.options).map((option) => <Radio key={option} value={option}>{option}</Radio>)}
              </RadioGroup>
            : <TextArea key={id} label={label} value={answers[id] ?? ''} isDisabled={locked} onChange={(value) => setAnswers((a) => ({ ...a, [id]: value }))} maxLength={1000} isInvalid={!!err(id)} errorMessage={err(id)} />
        })}
        {formError(action.error) && <Alert tone="danger" title="Not sent">{formError(action.error)}</Alert>}
        {!locked && <div className="sv-actions"><Button loading={action.isPending} onPress={() => action.mutate({ action: 'answerTracer', payload: { roundId: text(round.id), answers } })}>{round.answers ? 'Update answers' : 'Send answers'}</Button></div>}
        <p className="sv-hint">CCS reads the answers as totals by program and batch, never with your name.</p>
      </div>
    </Panel>
  )
}

type Question = { id: string; label: string; kind: 'choice' | 'text'; options?: string[]; required: boolean }
const keyFor = (label: string, taken: string[]) => {
  const words = label.toLowerCase().replace(/[^a-z0-9 ]/g, ' ').split(' ').filter(Boolean).slice(0, 3)
  const base = (words.map((w, i) => i ? w[0]!.toUpperCase() + w.slice(1) : w).join('') || 'question').replace(/^[^a-z]+/, '') || 'question'
  let key = base.slice(0, 28)
  for (let n = 2; taken.includes(key); n++) key = `${base.slice(0, 26)}${n}`
  return key
}

function RoundDialog({ round, standard, onClose }: { round?: Item; standard: Question[]; onClose: () => void }) {
  const action = useServiceAction('P59')
  const open = round?.status === 'open'
  const [title, setTitle] = useState(text(round?.title))
  const [batches, setBatches] = useState(texts(round?.batches).join(', '))
  const [closesOn, setClosesOn] = useState(text(round?.closesOn))
  const [questions, setQuestions] = useState<Question[]>(() => round ? items(round.questions) as unknown as Question[] : standard)
  const [draft, setDraft] = useState({ label: '', kind: 'choice', options: '', required: true })
  const err = (path: string) => fieldError(action.error, path)
  const years = batches.split(/[\s,]+/).filter(Boolean).map(Number)
  const add = () => {
    const options = draft.options.split('\n').map((o) => o.trim()).filter(Boolean)
    setQuestions((qs) => [...qs, { id: keyFor(draft.label, qs.map((q) => q.id)), label: draft.label.trim(), kind: draft.kind as Question['kind'], ...(draft.kind === 'choice' ? { options } : {}), required: draft.required }])
    setDraft({ label: '', kind: 'choice', options: '', required: true })
  }
  const canAdd = draft.label.trim().length >= 3 && (draft.kind === 'text' || draft.options.split('\n').filter((o) => o.trim()).length >= 2)
  const submit = () => action.mutate({ action: 'saveTracerRound', ...(round ? { recordId: text(round.id) } : {}), payload: { title, batches: years, closesOn, ...(open ? {} : { questions }) } }, { onSuccess: onClose })
  return (
    <Dialog title={round ? 'Edit survey round' : 'New survey round'} confirm={round ? 'Save' : 'Save as draft'} disabled={!title.trim() || !closesOn || !years.length} pending={action.isPending} error={action.error} onSubmit={submit} onClose={onClose}>
      <TextField label="Name" isRequired value={title} onChange={setTitle} maxLength={120} isInvalid={!!err('title')} errorMessage={err('title')} />
      <div className="sv-grid-2">
        <TextField label="Batches (graduating years)" description="Separate years with commas, like 2024, 2025." isRequired isDisabled={open} value={batches} onChange={setBatches} isInvalid={!!err('batches')} errorMessage={err('batches')} />
        <DatePicker label="Closes on" isRequired minValue={campusToday()} defaultValue={closesOn ? parseDate(closesOn) : undefined} onChange={(value) => setClosesOn(value?.toString() ?? '')} isInvalid={!!err('closesOn')} errorMessage={err('closesOn')} />
      </div>
      <p className="sv-file__label">Questions</p>
      {open && <p className="sv-hint">An open round keeps its questions and batches, so every answer means the same thing.</p>}
      <ol className="sv-questions">{questions.map((q, index) => (
        <li key={q.id} className="sv-row sv-row--split">
          <div>
            <p>{q.label}{q.required ? '' : ' (optional)'}</p>
            <p className="sv-hint">{q.kind === 'choice' ? (q.options ?? []).join(' · ') : 'Written answer'}</p>
            {err(`questions.${index}`) && <p className="sv-error">{err(`questions.${index}`)}</p>}
          </div>
          {!open && <div className="sv-actions"><Button size="sm" variant="secondary" isDisabled={questions.length === 1} onPress={() => setQuestions((qs) => qs.filter((x) => x.id !== q.id))}>Remove</Button></div>}
        </li>))}</ol>
      {!open && (
        <div className="sv-add-question">
          <TextField label="Add a question" value={draft.label} onChange={(label) => setDraft((d) => ({ ...d, label }))} maxLength={200} />
          <Select label="Answer" selectedKey={draft.kind} onSelectionChange={(key) => setDraft((d) => ({ ...d, kind: String(key) }))}>
            <SelectOption id="choice">Choose one</SelectOption>
            <SelectOption id="text">Written answer</SelectOption>
          </Select>
          {draft.kind === 'choice' && <TextArea label="Choices, one per line" value={draft.options} onChange={(options) => setDraft((d) => ({ ...d, options }))} />}
          <Checkbox isSelected={draft.required} onChange={(required) => setDraft((d) => ({ ...d, required }))}>Required</Checkbox>
          <div className="sv-actions"><Button size="sm" variant="secondary" isDisabled={!canAdd} onPress={add}>Add question</Button></div>
        </div>
      )}
    </Dialog>
  )
}

function Results({ round, programs }: { round: Item; programs: string[] }) {
  const results = object(round.results)
  const responded = Number(results.responded) || 0
  return (
    <div className="accs-stack">
      <Kpis label="Responses">
        <Kpi label="Answered" value={text(round.responses, '0')} note={`of ${text(round.eligible, '0')} alumni in these batches`} />
        <Kpi label="In this view" value={String(responded)} />
      </Kpis>
      <ProgramBatchFilters programs={programs} batches={texts(round.batches)} />
      {items(results.questions).map((q) => (
        <Panel key={text(q.id)} title={text(q.label)}>
          {q.kind === 'choice' ? (
            <ul className="sv-bars">{items(q.counts).map((c) => {
              const share = responded ? Math.round((Number(c.count) / responded) * 100) : 0
              return (
                <li key={text(c.option)} className="sv-bar">
                  <span>{text(c.option)}</span>
                  <span className="sv-bar__track" aria-hidden><span className="sv-bar__fill" style={{ width: `${share}%` }} /></span>
                  <span className="accs-mono">{text(c.count)} · {share}%</span>
                </li>
              )
            })}</ul>
          ) : texts(q.answers).length ? <ul className="sv-answers">{texts(q.answers).map((a, i) => <li key={i}>{a}</li>)}</ul> : <p className="sv-hint">No written answers yet.</p>}
        </Panel>
      ))}
    </div>
  )
}

function ManageSurveys({ data }: { data: Item }) {
  const action = useServiceAction('P59')
  const filters = useFilters()
  const [editing, setEditing] = useState<{ round?: Item } | null>(null)
  const rounds = items(data.rounds)
  const record = data.record ? object(data.record) : null
  const [confirming, setConfirming] = useState<{ round: Item; name: 'openTracerRound' | 'closeTracerRound' | 'deleteTracerRound' } | null>(null)
  if (record) return (
    <div className="accs-stack">
      <PageHeader title={text(record.title)} crumbs={[{ label: 'Tracer survey', href: '/alumni/survey' }]} description={`${batchList(record)} · ${roundLabel[text(record.status)]} · closes ${formatDate(text(record.closesOn))}`} />
      <Results round={record} programs={texts(data.programs)} />
    </div>
  )
  return (
    <div className="accs-stack">
      <PageHeader title="Tracer survey" description="Ask graduating batches where they are now. Alumni answer while a round is open; you see totals by program and batch." actions={<Button onPress={() => setEditing({})}>New survey round</Button>} />
      {action.error && <Alert tone="danger" title="Not done">{formError(action.error)}</Alert>}
      <Panel flush title="Survey rounds" action={<span className="accs-mono">{rounds.length}</span>}>
        {rounds.length ? <ul className="accs-rows">{rounds.map((round) => (
          <li key={text(round.id)} className="accs-row sv-row sv-row--split">
            <div>
              <p className="sv-row__title">{text(round.title)}</p>
              <p className="sv-hint">{batchList(round)} · closes {formatDate(text(round.closesOn))} · {text(round.responses, '0')} of {text(round.eligible, '0')} answered</p>
              <StatusChip tone={roundTone[text(round.status)]}>{roundLabel[text(round.status)]}</StatusChip>
            </div>
            <div className="sv-actions">
              {round.status !== 'draft' && <Button size="sm" onPress={() => filters.set('id', text(round.id))}>Results</Button>}
              {round.status !== 'closed' && <Button size="sm" variant="secondary" onPress={() => setEditing({ round })}>Edit</Button>}
              {round.status === 'draft' && <Button size="sm" onPress={() => setConfirming({ round, name: 'openTracerRound' })}>Open</Button>}
              {round.status === 'open' && <Button size="sm" variant="secondary" onPress={() => setConfirming({ round, name: 'closeTracerRound' })}>Close</Button>}
              {round.status === 'draft' && <Button size="sm" variant="secondary" onPress={() => setConfirming({ round, name: 'deleteTracerRound' })}>Delete</Button>}
            </div>
          </li>))}</ul> : <Empty title="No survey rounds yet">Start one with the standard questions, then open it when it is ready.</Empty>}
      </Panel>
      {editing && <RoundDialog round={editing.round} standard={items(data.standardQuestions) as unknown as Question[]} onClose={() => setEditing(null)} />}
      {confirming && (() => {
        // Opening notifies alumni, and closing or deleting cannot be undone, so each asks first.
        const { round, name } = confirming
        const copy = {
          openTracerRound: { title: `Open "${text(round.title)}"?`, confirm: 'Open survey', body: `Alumni of ${batchList(round)} are notified and can answer until ${formatDate(text(round.closesOn))}. The questions and batches cannot change once it is open.` },
          closeTracerRound: { title: `Close "${text(round.title)}"?`, confirm: 'Close survey', body: 'Alumni can no longer answer, and a closed round cannot be opened again. The results stay available.' },
          deleteTracerRound: { title: `Delete "${text(round.title)}"?`, confirm: 'Delete draft', body: 'The draft and its questions are removed.' },
        }[name]
        return <Dialog title={copy.title} confirm={copy.confirm} pending={action.isPending} error={action.error} onClose={() => setConfirming(null)} onSubmit={() => action.mutate({ action: name, recordId: text(round.id) }, { onSuccess: () => setConfirming(null) })}><p>{copy.body}</p></Dialog>
      })()}
    </div>
  )
}

function AnswerSurveys({ data }: { data: Item }) {
  const rounds = items(data.rounds)
  return (
    <div className="accs-stack">
      <PageHeader title="Tracer survey" description="Tell CCS where you are now. Your answers help the college improve its programs." />
      {rounds.length ? rounds.map((round) => <SurveyForm key={text(round.id)} round={round} />) : <Empty title="No survey is open for your batch">You get a notification when one opens.</Empty>}
    </div>
  )
}

export function TracerSurveyPage() {
  const page = usePage('P59')
  if (page.isPending) return <PageLoading title="Tracer survey" />
  if (page.isError) return <ViewState kind="error" title="The tracer survey didn't load" description={page.error.message} actions={<Button variant="secondary" onPress={() => void page.refetch()}>Try again</Button>} />
  const data = page.data.data
  return 'standardQuestions' in data ? <ManageSurveys data={data} /> : <AnswerSurveys data={data} />
}

// --- P60 Graduates -----------------------------------------------------------------------------------------------------

function GraduatesScreen({ data }: { data: Item }) {
  const action = useServiceAction('P60')
  const filters = useFilters()
  const [chosen, setChosen] = useState<string[]>([])
  const [marking, setMarking] = useState(false)
  const [undoing, setUndoing] = useState<Item | null>(null)
  const [batch, setBatch] = useState(text(data.thisYear))
  const [graduatedOn, setGraduatedOn] = useState('')
  const [reason, setReason] = useState('')
  const students = items(data.students)
  const graduates = items(data.graduates)
  const err = (path: string) => fieldError(action.error, path)
  const toggle = (id: string, on: boolean) => setChosen((ids) => on ? [...ids, id] : ids.filter((x) => x !== id))
  const markable = students.filter((s) => !s.representative).map((s) => text(s.id))
  return (
    <div className="accs-stack">
      <PageHeader title="Graduates" description="Mark students who graduated. Their accounts become alumni accounts: they keep their sign-in and records, and leave their classes." actions={<Button isDisabled={!chosen.length} onPress={() => setMarking(true)}>Mark {chosen.length || ''} as graduates</Button>} />
      {action.error && !marking && !undoing && <Alert tone="danger" title="Not done">{formError(action.error)}</Alert>}
      <ProgramBatchFilters programs={texts(data.programs)} batches={['4', '3', '2', '1']} batchLabel="Year level" placeholder="Name or student ID" />
      <Panel flush title="Students" action={<span className="accs-mono">{text(data.totalStudents, '0')}</span>}>
        {students.length ? (
          <>
            <div className="accs-row sv-row"><Checkbox isSelected={markable.length > 0 && markable.every((id) => chosen.includes(id))} onChange={(on) => setChosen(on ? markable : [])}>Choose everyone shown</Checkbox></div>
            <PagedList items={students} noun="students" resetKey={filters.raw}>
              {(shown) => <ul className="accs-rows">{shown.map((s) => (
                <li key={text(s.id)} className="accs-row sv-row">
                  <Checkbox isSelected={chosen.includes(text(s.id))} isDisabled={s.representative === true} onChange={(on) => toggle(text(s.id), on)}>
                    {text(s.name)} <span className="sv-hint">{[text(s.studentId), `${text(s.program)} ${text(s.year)}${text(s.section)}`, text(s.campus)].filter(Boolean).join(' · ')}</span>
                  </Checkbox>
                  {s.representative === true && <p className="sv-hint">Represents a student organization. Pass that role to another student first.</p>}
                </li>))}</ul>}
            </PagedList>
          </>
        ) : <Empty title="No student matches">Try another program, year level or name.</Empty>}
      </Panel>
      <Panel flush title="Marked graduates" action={<span className="accs-mono">{graduates.length}</span>}>
        {graduates.length ? <ul className="accs-rows">{graduates.map((g) => (
          <li key={text(g.id)} className="accs-row sv-row sv-row--split">
            <div>
              <p className="sv-row__title">{text(g.name)} <span className="sv-hint">{text(g.program)} · Class of {text(g.batch)}</span></p>
              <p className="sv-hint">Graduated {formatDate(text(g.graduatedOn))} · marked by {text(g.markedBy)} · {g.listed ? 'listed in the directory' : 'not listed'}</p>
            </div>
            <div className="sv-actions"><Button size="sm" variant="secondary" onPress={() => { setReason(''); setUndoing(g) }}>Undo</Button></div>
          </li>))}</ul> : <Empty title="No graduates yet">Choose students above and mark them as graduates.</Empty>}
      </Panel>
      {marking && (
        <Dialog title={`Mark ${chosen.length} as graduates?`} confirm="Mark as graduates" disabled={!graduatedOn || !batch} pending={action.isPending} error={action.error} onClose={() => setMarking(false)}
          onSubmit={() => action.mutate({ action: 'markGraduates', payload: { studentIds: chosen, batch: Number(batch), graduatedOn } }, { onSuccess: () => { setChosen([]); setMarking(false) } })}>
          <p className="sv-hint">Their accounts become alumni accounts right away. They are told, and can fill in an alumni profile. You can undo a mistake.</p>
          <div className="sv-grid-2">
            <TextField label="Batch (graduating year)" isRequired inputMode="numeric" value={batch} onChange={setBatch} isInvalid={!!err('batch')} errorMessage={err('batch')} />
            <DatePicker label="Graduated on" isRequired maxValue={campusToday()} onChange={(value) => setGraduatedOn(value?.toString() ?? '')} isInvalid={!!err('graduatedOn')} errorMessage={err('graduatedOn')} />
          </div>
        </Dialog>
      )}
      {undoing && (
        <Dialog title={`Make ${text(undoing.name)} a student again?`} confirm="Undo the mark" disabled={reason.trim().length < 3} pending={action.isPending} error={action.error} onClose={() => setUndoing(null)}
          onSubmit={() => action.mutate({ action: 'restoreStudent', recordId: text(undoing.id), reason, payload: {} }, { onSuccess: () => setUndoing(null) })}>
          <p className="sv-hint">The account goes back to its section and year level. Its alumni profile and tracer answers are removed.</p>
          <TextArea label="Why?" isRequired value={reason} onChange={setReason} maxLength={500} />
        </Dialog>
      )}
    </div>
  )
}

export function GraduatesPage() {
  const page = usePage('P60')
  if (page.isPending) return <PageLoading title="Graduates" />
  if (page.isError) return <ViewState kind="error" title="Graduates didn't load" description={page.error.message} actions={<Button variant="secondary" onPress={() => void page.refetch()}>Try again</Button>} />
  return <GraduatesScreen data={page.data.data} />
}
