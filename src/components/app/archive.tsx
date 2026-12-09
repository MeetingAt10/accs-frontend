import { Alert, Button, Modal, ModalActions, ModalBody, Search, Select, SelectOption, Tag, TagGroup, TextArea, TextField, ViewState, toast } from '@meetingat10/design-system/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState, type ChangeEvent } from 'react'

import { completePaperUpload, paperFilePath, sendMaterialFile, startPaperUpload } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { keepFilteredPage, pageQuery } from '@/lib/queries'
import { Empty, PageHeader, Panel, StatusChip, type Tone } from '@/components/app/page-shell'
import { PagedList } from '@/components/app/paging'
import { PageLoading } from '@/components/app/skeleton-page'
import { fieldError, fileSize, formError, items, object, text, texts, useFilters, useServiceAction, type Item } from '@/components/app/service-kit'
import './services.css'

// The Capstone Archive (P55, proposal Phase 2, decided 9 December 2026). Everyone in the college reads the published
// papers' details and abstracts; faculty, the Chairs, the Dean and the Secretary also open the PDF. A Chair manages their
// program's papers, the Dean every program's: a draft is published once its PDF is confirmed, and a published paper is
// withdrawn, never deleted.

const statusTone: Record<string, Tone> = { draft: 'neutral', published: 'ok', withdrawn: 'warn' }
const statusLabel: Record<string, string> = { draft: 'Draft', published: 'Published', withdrawn: 'Withdrawn' }
const programs = ['BSIT', 'BSCS', 'BSIS']

function PaperForm({ paper, managedPrograms, onClose }: { paper?: Item; managedPrograms: string[]; onClose: (id?: string) => void }) {
  const action = useServiceAction('P55')
  const [title, setTitle] = useState(text(paper?.title))
  const [authors, setAuthors] = useState(texts(paper?.authors).join('\n'))
  const [adviser, setAdviser] = useState(text(paper?.adviser))
  const [program, setProgram] = useState(text(paper?.program, managedPrograms[0] ?? ''))
  const [schoolYear, setSchoolYear] = useState(text(paper?.schoolYear))
  const [abstract, setAbstract] = useState(text(paper?.abstract))
  const [keywords, setKeywords] = useState(texts(paper?.keywords).join(', '))
  const save = () => action.mutate({
    action: 'savePaper', ...(paper ? { recordId: text(paper.id) } : {}),
    payload: {
      title, authors: authors.split('\n').map((name) => name.trim()).filter(Boolean), ...(adviser.trim() ? { adviser } : {}), program, schoolYear, abstract,
      keywords: keywords.split(',').map((word) => word.trim()).filter(Boolean),
    },
  }, { onSuccess: (result) => onClose(text(object(result.record).id)) })
  const err = (path: string) => fieldError(action.error, path)
  return (
    <Modal title={paper ? 'Edit paper' : 'Add a paper'} isOpen onOpenChange={(open) => { if (!open) onClose() }}>
      <ModalBody>
        <TextField label="Title" isRequired value={title} onChange={setTitle} maxLength={200} isInvalid={!!err('title')} errorMessage={err('title')} />
        <TextArea label="Authors" description="One name per line." isRequired value={authors} onChange={setAuthors} isInvalid={!!err('authors')} errorMessage={err('authors')} />
        <TextField label="Adviser" value={adviser} onChange={setAdviser} maxLength={100} isInvalid={!!err('adviser')} errorMessage={err('adviser')} />
        <div className="sv-grid">
          <Select label="Program" isRequired selectedKey={program || null} onSelectionChange={(key) => setProgram(String(key ?? ''))} isInvalid={!!err('program')} errorMessage={err('program')}>
            {managedPrograms.map((entry) => <SelectOption id={entry} key={entry}>{entry}</SelectOption>)}
          </Select>
          <TextField label="School year" description="For example 2025-2026." isRequired value={schoolYear} onChange={setSchoolYear} maxLength={9} isInvalid={!!err('schoolYear')} errorMessage={err('schoolYear')} />
        </div>
        <TextArea label="Abstract" isRequired value={abstract} onChange={setAbstract} maxLength={5000} description="At least 100 characters. Students and alumni read this, not the PDF." isInvalid={!!err('abstract')} errorMessage={err('abstract')} />
        <TextField label="Keywords" description="Separated by commas." value={keywords} onChange={setKeywords} isInvalid={!!err('keywords')} errorMessage={err('keywords')} />
        {formError(action.error) && <Alert tone="danger" title="The paper wasn't saved">{formError(action.error)}</Alert>}
      </ModalBody>
      <ModalActions>
        <Button variant="secondary" onPress={() => onClose()}>Cancel</Button>
        <Button loading={action.isPending} isDisabled={!title.trim() || !authors.trim() || !program || !schoolYear.trim() || !abstract.trim()} onPress={save}>{paper ? 'Save' : 'Save as draft'}</Button>
      </ModalActions>
    </Modal>
  )
}

function PdfUpload({ paperId }: { paperId: string }) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBusy(true); setProblem('')
    try {
      const started = await startPaperUpload(paperId, { fileName: file.name, contentType: file.type || 'application/pdf', size: file.size })
      await sendMaterialFile(started.record.upload, file)
      await completePaperUpload(paperId)
      await queryClient.invalidateQueries({ queryKey: ['page'] })
      toast('PDF added.', { tone: 'success' })
    } catch (error) {
      const fields = (error as { fields?: { message: string }[] }).fields
      setProblem(fields?.map((field) => field.message).join(' ') || (error instanceof Error ? error.message : 'The PDF was not uploaded.'))
    } finally { setBusy(false) }
  }
  return (
    <div className="sv-upload">
      <label className="sv-file">
        <span className="sv-file__label">{busy ? 'Uploading…' : 'Upload the PDF'}</span>
        <input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={(event) => void choose(event)} />
        <span className="sv-hint">PDF only, up to 20 MB. A new PDF replaces the current one once it is confirmed.</span>
      </label>
      {problem && <Alert tone="danger" title="The PDF wasn't added">{problem}</Alert>}
    </div>
  )
}

function ReasonDialog({ title, label, confirm, onSubmit, onClose, pending, error }: { title: string; label: string; confirm: string; onSubmit: (reason: string) => void; onClose: () => void; pending: boolean; error: unknown }) {
  const [reason, setReason] = useState('')
  return (
    <Modal title={title} isOpen onOpenChange={(open) => { if (!open) onClose() }}>
      <ModalBody>
        <TextArea label={label} isRequired value={reason} onChange={setReason} maxLength={500} isInvalid={!!fieldError(error, 'reason')} errorMessage={fieldError(error, 'reason')} />
        {formError(error) && <Alert tone="danger" title="Not done">{formError(error)}</Alert>}
      </ModalBody>
      <ModalActions>
        <Button variant="secondary" onPress={onClose}>Cancel</Button>
        <Button loading={pending} isDisabled={reason.trim().length < 5} onPress={() => onSubmit(reason)}>{confirm}</Button>
      </ModalActions>
    </Modal>
  )
}

function PaperDetail({ paper, managedPrograms }: { paper: Item; managedPrograms: string[] }) {
  const action = useServiceAction('P55')
  const [editing, setEditing] = useState(false)
  const [withdrawing, setWithdrawing] = useState(false)
  const pdf = object(paper.pdf)
  const status = text(paper.status)
  const canEdit = paper.canEdit === true
  const id = text(paper.id)
  return (
    <div className="accs-stack">
      <PageHeader
        title={text(paper.title)}
        crumbs={[{ label: 'Services', site: 'services' }, { label: 'Capstone Archive', href: '/archive' }]}
        description={`${text(paper.program)} · School year ${text(paper.schoolYear)}${text(paper.publishedAt) ? ` · Published ${formatDate(paper.publishedAt)}` : ''}`}
        actions={canEdit ? <Button variant="secondary" onPress={() => setEditing(true)}>Edit details</Button> : undefined}
      />
      {canEdit && (
        <Panel title="Managing this paper" action={<StatusChip tone={statusTone[status]}>{statusLabel[status] ?? status}</StatusChip>}>
          <div className="accs-stack">
            <p className="sv-hint">
              Added by {text(paper.addedBy)} · last changed {formatDate(paper.updatedAt)} ·{' '}
              {paper.hasPdf ? `PDF: ${text(pdf.fileName)} (${fileSize(pdf.size)})` : 'No PDF yet'}
              {object(paper.uploading).fileName ? ` · an upload of ${text(object(paper.uploading).fileName)} is not confirmed yet` : ''}
            </p>
            <PdfUpload paperId={id} />
            <div className="sv-actions">
              {status !== 'published' && <Button loading={action.isPending} isDisabled={!paper.hasPdf} onPress={() => action.mutate({ action: 'publishPaper', recordId: id })}>{status === 'withdrawn' ? 'Publish again' : 'Publish'}</Button>}
              {status === 'published' && <Button variant="secondary" onPress={() => setWithdrawing(true)}>Withdraw</Button>}
              {status === 'draft' && !paper.publishedAt && <Button variant="secondary" onPress={() => action.mutate({ action: 'deletePaper', recordId: id })}>Delete draft</Button>}
            </div>
            {!paper.hasPdf && status !== 'published' && <p className="sv-hint">Upload the PDF to publish the paper.</p>}
            {action.error && !withdrawing && <Alert tone="danger" title="Not done">{formError(action.error) ?? 'Check the details.'}</Alert>}
          </div>
        </Panel>
      )}
      <Panel title="Abstract">
        <div className="accs-stack">
          <p className="sv-abstract">{text(paper.abstract)}</p>
          {texts(paper.keywords).length > 0 && (
            <TagGroup label="Keywords">{texts(paper.keywords).map((word) => <Tag key={word} id={word}>{word}</Tag>)}</TagGroup>
          )}
        </div>
      </Panel>
      <Panel title="Details">
        <dl className="sv-facts">
          <dt>Authors</dt><dd>{texts(paper.authors).join(', ')}</dd>
          {text(paper.adviser) && <><dt>Adviser</dt><dd>{text(paper.adviser)}</dd></>}
          <dt>Program</dt><dd>{text(paper.program)}</dd>
          <dt>School year</dt><dd>{text(paper.schoolYear)}</dd>
        </dl>
      </Panel>
      <Panel title="Full paper">
        {pdf.url ? (
          <div className="sv-actions">
            <a className="sv-link-button" href={paperFilePath(id, true)} target="_blank" rel="noreferrer">View PDF</a>
            <a className="sv-link-button sv-link-button--secondary" href={paperFilePath(id)}>Download ({fileSize(pdf.size)})</a>
          </div>
        ) : canEdit ? <p className="sv-hint">No PDF uploaded yet.</p>
          : <p className="sv-hint">The full paper is kept for faculty, the Program Chairs, the Dean and the CCS Secretary. The abstract above summarizes it.</p>}
      </Panel>
      {editing && <PaperForm paper={paper} managedPrograms={managedPrograms} onClose={() => setEditing(false)} />}
      {withdrawing && (
        <ReasonDialog title="Withdraw this paper?" label="Why is it withdrawn?" confirm="Withdraw" pending={action.isPending} error={action.error}
          onClose={() => setWithdrawing(false)} onSubmit={(reason) => action.mutate({ action: 'withdrawPaper', recordId: id, payload: { reason } }, { onSuccess: () => setWithdrawing(false) })} />
      )}
    </div>
  )
}

function ArchiveList({ data }: { data: Item }) {
  const filters = useFilters()
  const [adding, setAdding] = useState(false)
  const papers = items(data.papers)
  const filterData = object(data.filters)
  const managed = texts(data.managedPrograms)
  const canManage = data.canManage === true
  return (
    <div className="accs-stack">
      <PageHeader
        title="Capstone Archive"
        description={canManage ? `Capstone papers of the college. You manage ${managed.join(', ')} papers.` : 'Capstone papers of the college: their details and abstracts.'}
        actions={canManage ? <Button onPress={() => setAdding(true)}>Add a paper</Button> : undefined}
      />
      <div className="sv-filters">
        <Search label="Search papers" placeholder="Title, author, adviser, keyword" defaultValue={filters.get('q')} onSubmit={(value) => filters.set('q', value.trim())} onClear={() => filters.set('q', '')} />
        <Select label="Program" selectedKey={filters.get('program') || 'all'} onSelectionChange={(key) => filters.set('program', key === 'all' ? '' : String(key))}>
          {[<SelectOption id="all" key="all">All programs</SelectOption>, ...texts(filterData.programs).map((entry) => <SelectOption id={entry} key={entry}>{entry}</SelectOption>)]}
        </Select>
        <Select label="School year" selectedKey={filters.get('year') || 'all'} onSelectionChange={(key) => filters.set('year', key === 'all' ? '' : String(key))}>
          {[<SelectOption id="all" key="all">All years</SelectOption>, ...texts(filterData.schoolYears).map((entry) => <SelectOption id={entry.slice(0, 4)} key={entry}>{entry}</SelectOption>)]}
        </Select>
        {canManage && (
          <Select label="Status" selectedKey={filters.get('status') || 'all'} onSelectionChange={(key) => filters.set('status', key === 'all' ? '' : String(key))}>
            <SelectOption id="all">All</SelectOption><SelectOption id="draft">Drafts</SelectOption><SelectOption id="published">Published</SelectOption><SelectOption id="withdrawn">Withdrawn</SelectOption>
          </Select>
        )}
      </div>
      <Panel flush title="Papers" action={<span className="accs-mono">{papers.length}</span>}>
        {papers.length ? (
          <PagedList items={papers} noun="papers" resetKey={filters.raw}>
            {(shown) => (
              <ul className="accs-rows">
                {shown.map((paper) => (
                  <li key={text(paper.id)} className="accs-row sv-row">
                    <Link to="/archive/$paperId" params={{ paperId: text(paper.id) }} className="sv-row__title">{text(paper.title)}</Link>
                    <p className="sv-hint">
                      {texts(paper.authors).join(', ')} · {text(paper.program)} · {text(paper.schoolYear)}
                      {paper.status !== undefined && <> {' '}<StatusChip tone={statusTone[text(paper.status)]}>{statusLabel[text(paper.status)]}</StatusChip></>}
                    </p>
                    <p className="sv-row__excerpt">{text(paper.abstract)}</p>
                  </li>
                ))}
              </ul>
            )}
          </PagedList>
        ) : <Empty title={filters.raw ? 'No paper matches' : 'No papers yet'}>{filters.raw ? 'Try other words or filters.' : canManage ? 'Add the first paper.' : 'Published capstone papers show here.'}</Empty>}
      </Panel>
      {adding && <PaperForm managedPrograms={managed.length ? managed : programs} onClose={() => setAdding(false)} />}
    </div>
  )
}

export function ArchivePage({ paperId }: { paperId?: string }) {
  const filters = useFilters()
  const page = useQuery({ ...pageQuery('P55', paperId, paperId ? '' : filters.raw), placeholderData: (previous, previousQuery) => !paperId && keepFilteredPage(previousQuery?.queryKey, 'P55') ? previous : undefined })
  if (page.isPending) return <PageLoading title="Capstone Archive" />
  if (page.isError) return <ViewState kind="error" title={paperId ? "This paper isn't available" : "The archive didn't load"} description={page.error.message} actions={<Button variant="secondary" onPress={() => void page.refetch()}>Try again</Button>} />
  const data = page.data.data
  return paperId ? <PaperDetail paper={object(data.record)} managedPrograms={texts(data.managedPrograms)} /> : <ArchiveList data={data} />
}
