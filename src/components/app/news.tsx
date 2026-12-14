import { Alert, Button, Modal, ModalActions, ModalBody, Radio, RadioGroup, Search, Select, SelectOption, TextArea, TextField, ViewState, toast } from '@meetingat10/design-system/react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState, type ChangeEvent } from 'react'

import { completeCoverUpload, newsCoverPath, sendMaterialFile, startCoverUpload } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { keepFilteredPage, pageQuery } from '@/lib/queries'
import { Empty, PageHeader, Panel, StatusChip, type Tone } from '@/components/app/page-shell'
import { PagedList } from '@/components/app/paging'
import { PageLoading } from '@/components/app/skeleton-page'
import { fieldError, formError, items, object, text, texts, useFilters, useServiceAction, type Item } from '@/components/app/service-kit'
import './services.css'

// CCS News (P64, proposal Phase 3, 12 December 2026). The college reads the published stories; alumni read only the
// stories meant for them. The Dean and the CCS Secretary write for the whole college or one program, a Program Chair
// for their own program. A draft is published, and a published story is withdrawn, never deleted.

const statusTone: Record<string, Tone> = { draft: 'neutral', published: 'ok', withdrawn: 'warn' }
const statusLabel: Record<string, string> = { draft: 'Draft', published: 'Published', withdrawn: 'Withdrawn' }
const college = 'college'
type Scope = { programs: string[]; college: boolean; audiences: Record<string, string> }
const scopeOf = (data: Item): Scope => ({ programs: texts(data.writePrograms), college: data.writesCollege === true, audiences: object(data.audienceLabels) as Record<string, string> })
const where = (story: Item) => text(story.program) || 'All programs'

function StoryForm({ story, scope, onClose }: { story?: Item; scope: Scope; onClose: (id?: string) => void }) {
  const action = useServiceAction('P64')
  const [title, setTitle] = useState(text(story?.title))
  const [summary, setSummary] = useState(text(story?.summary))
  const [body, setBody] = useState(text(story?.body))
  const [program, setProgram] = useState(story ? text(story.program, college) : scope.college ? college : scope.programs[0] ?? '')
  const [audience, setAudience] = useState(text(story?.audience, 'college'))
  const save = () => action.mutate({
    action: 'saveStory', ...(story ? { recordId: text(story.id) } : {}),
    payload: { title, summary, body, audience, ...(program && program !== college ? { program } : {}) },
  }, { onSuccess: (result) => onClose(text(object(result.record).id)) })
  const err = (path: string) => fieldError(action.error, path)
  return (
    <Modal title={story ? 'Edit story' : 'Write a story'} isOpen onOpenChange={(open) => { if (!open) onClose() }}>
      <ModalBody>
        <TextField label="Title" isRequired value={title} onChange={setTitle} maxLength={150} isInvalid={!!err('title')} errorMessage={err('title')} />
        <TextArea label="Summary" description="One or two sentences, shown in the list." isRequired value={summary} onChange={setSummary} maxLength={300} isInvalid={!!err('summary')} errorMessage={err('summary')} />
        <TextArea label="Story" description="Leave a blank line between paragraphs." isRequired value={body} onChange={setBody} maxLength={10000} isInvalid={!!err('body')} errorMessage={err('body')} />
        <Select label="For" isRequired selectedKey={program || null} onSelectionChange={(key) => setProgram(String(key ?? ''))} isInvalid={!!err('program')} errorMessage={err('program')}>
          {[...(scope.college ? [<SelectOption id={college} key={college}>All programs</SelectOption>] : []), ...scope.programs.map((entry) => <SelectOption id={entry} key={entry}>{entry}</SelectOption>)]}
        </Select>
        <RadioGroup label="Who reads it" isRequired value={audience} onChange={setAudience} isInvalid={!!err('audience')} errorMessage={err('audience')}
          description="Alumni see only the stories meant for them.">
          {Object.entries(scope.audiences).map(([id, label]) => <Radio key={id} value={id}>{label}</Radio>)}
        </RadioGroup>
        {formError(action.error) && <Alert tone="danger" title="The story wasn't saved">{formError(action.error)}</Alert>}
      </ModalBody>
      <ModalActions>
        <Button variant="secondary" onPress={() => onClose()}>Cancel</Button>
        <Button loading={action.isPending} isDisabled={!title.trim() || !summary.trim() || !body.trim() || !program} onPress={save}>{story ? 'Save' : 'Save as draft'}</Button>
      </ModalActions>
    </Modal>
  )
}

function CoverUpload({ storyId, hasCover }: { storyId: string; hasCover: boolean }) {
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const choose = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setBusy(true); setProblem('')
    try {
      const started = await startCoverUpload(storyId, { fileName: file.name, contentType: file.type || 'application/octet-stream', size: file.size })
      await sendMaterialFile(started.record.upload, file)
      await completeCoverUpload(storyId)
      await queryClient.invalidateQueries({ queryKey: ['page'] })
      toast(hasCover ? 'Cover picture replaced.' : 'Cover picture added.', { tone: 'success' })
    } catch (error) {
      const fields = (error as { fields?: { message: string }[] }).fields
      setProblem(fields?.map((field) => field.message).join(' ') || (error instanceof Error ? error.message : 'The picture was not uploaded.'))
    } finally { setBusy(false) }
  }
  return (
    <div className="sv-upload">
      <label className="sv-file">
        <span className="sv-file__label">{busy ? 'Uploading…' : hasCover ? 'Replace the cover picture' : 'Add a cover picture'}</span>
        <input type="file" accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" disabled={busy} onChange={(event) => void choose(event)} />
        <span className="sv-hint">PNG, JPEG or WebP, up to 10 MB. Optional.</span>
      </label>
      {problem && <Alert tone="danger" title="The picture wasn't added">{problem}</Alert>}
    </div>
  )
}

function StoryDetail({ story, scope }: { story: Item; scope: Scope }) {
  const action = useServiceAction('P64')
  const [editing, setEditing] = useState(false)
  const status = text(story.status)
  const canEdit = story.canEdit === true
  const id = text(story.id)
  const cover = object(story.cover)
  const paragraphs = text(story.body).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean)
  return (
    <div className="accs-stack">
      <PageHeader
        title={text(story.title)}
        crumbs={[{ label: 'Services', site: 'services' }, { label: 'CCS News', href: '/news' }]}
        description={[where(story), text(story.publishedAt) ? formatDate(story.publishedAt) : '', text(story.author)].filter(Boolean).join(' · ')}
        actions={canEdit ? <Button variant="secondary" onPress={() => setEditing(true)}>Edit story</Button> : undefined}
      />
      {canEdit && (
        <Panel title="Managing this story" action={<StatusChip tone={statusTone[status]}>{statusLabel[status] ?? status}</StatusChip>}>
          <div className="accs-stack">
            <p className="sv-hint">
              For {text(story.program) || 'all programs'} · read by {text(story.audienceLabel).toLowerCase()} · last changed {formatDate(story.updatedAt)}
              {object(story.uploading).fileName ? ` · an upload of ${text(object(story.uploading).fileName)} is not confirmed yet` : ''}
            </p>
            <CoverUpload storyId={id} hasCover={!!cover.url} />
            <div className="sv-actions">
              {status !== 'published' && <Button loading={action.isPending} onPress={() => action.mutate({ action: 'publishStory', recordId: id })}>{status === 'withdrawn' ? 'Publish again' : 'Publish'}</Button>}
              {status === 'published' && <Button variant="secondary" onPress={() => action.mutate({ action: 'withdrawStory', recordId: id })}>Withdraw</Button>}
              {!!cover.url && <Button variant="secondary" onPress={() => action.mutate({ action: 'removeCover', recordId: id })}>Remove cover</Button>}
              {status === 'draft' && !story.publishedAt && <Button variant="secondary" onPress={() => action.mutate({ action: 'deleteStory', recordId: id })}>Delete draft</Button>}
            </div>
            {action.error && <Alert tone="danger" title="Not done">{formError(action.error) ?? 'Check the details.'}</Alert>}
          </div>
        </Panel>
      )}
      <article className="nw-story">
        {!!cover.url && <img className="nw-story__cover" src={newsCoverPath(id)} alt="" />}
        <p className="nw-story__summary">{text(story.summary)}</p>
        {paragraphs.map((paragraph, i) => <p key={i} className="nw-story__text">{paragraph}</p>)}
      </article>
      {editing && <StoryForm story={story} scope={scope} onClose={() => setEditing(false)} />}
    </div>
  )
}

function NewsList({ data }: { data: Item }) {
  const filters = useFilters()
  const [writing, setWriting] = useState(false)
  const stories = items(data.stories)
  const filterData = object(data.filters)
  const scope = scopeOf(data)
  const canWrite = data.canWrite === true
  const forOptions = [...(filterData.college === true ? [{ id: college, label: 'All programs' }] : []), ...texts(filterData.programs).map((entry) => ({ id: entry, label: entry }))]
  return (
    <div className="accs-stack">
      <PageHeader
        title="CCS News"
        description={canWrite ? `News from the college. You write for ${[...(scope.college ? ['all programs'] : []), ...scope.programs].join(', ')}.` : 'News from the College of Computer Studies.'}
        actions={canWrite ? <Button onPress={() => setWriting(true)}>Write a story</Button> : undefined}
      />
      <div className="sv-filters">
        <Search label="Search news" placeholder="Title or words in the story" defaultValue={filters.get('q')} onSubmit={(value) => filters.set('q', value.trim())} onClear={() => filters.set('q', '')} />
        <Select label="For" selectedKey={filters.get('program') || 'all'} onSelectionChange={(key) => filters.set('program', key === 'all' ? '' : String(key))}>
          {[<SelectOption id="all" key="all">Everything</SelectOption>, ...forOptions.map((entry) => <SelectOption id={entry.id} key={entry.id}>{entry.label}</SelectOption>)]}
        </Select>
        {canWrite && (
          <Select label="Status" selectedKey={filters.get('status') || 'all'} onSelectionChange={(key) => filters.set('status', key === 'all' ? '' : String(key))}>
            <SelectOption id="all">All</SelectOption><SelectOption id="draft">Drafts</SelectOption><SelectOption id="published">Published</SelectOption><SelectOption id="withdrawn">Withdrawn</SelectOption>
          </Select>
        )}
      </div>
      <Panel flush title="Stories" action={<span className="accs-mono">{stories.length}</span>}>
        {stories.length ? (
          <PagedList items={stories} noun="stories" resetKey={filters.raw}>
            {(shown) => (
              <ul className="accs-rows">
                {shown.map((story) => (
                  <li key={text(story.id)} className={`accs-row sv-row${object(story.cover).url ? ' nw-row' : ''}`}>
                    {!!object(story.cover).url && <img className="nw-row__cover" src={newsCoverPath(text(story.id))} alt="" loading="lazy" />}
                    <div className="nw-row__text">
                      <Link to="/news/$storyId" params={{ storyId: text(story.id) }} className="sv-row__title">{text(story.title)}</Link>
                      <p className="sv-hint">
                        {[where(story), text(story.publishedAt) ? formatDate(story.publishedAt) : 'Not published', ...(canWrite ? [text(story.audienceLabel)] : [])].join(' · ')}
                        {story.status !== undefined && <> {' '}<StatusChip tone={statusTone[text(story.status)]}>{statusLabel[text(story.status)]}</StatusChip></>}
                      </p>
                      <p className="sv-row__excerpt">{text(story.summary)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </PagedList>
        ) : <Empty title={filters.raw ? 'No story matches' : 'No news yet'}>{filters.raw ? 'Try other words or filters.' : canWrite ? 'Write the first story.' : 'News from the college shows here.'}</Empty>}
      </Panel>
      {writing && <StoryForm scope={scope} onClose={() => setWriting(false)} />}
    </div>
  )
}

export function NewsPage({ storyId }: { storyId?: string }) {
  const filters = useFilters()
  const page = useQuery({ ...pageQuery('P64', storyId, storyId ? '' : filters.raw), placeholderData: (previous, previousQuery) => !storyId && keepFilteredPage(previousQuery?.queryKey, 'P64') ? previous : undefined })
  if (page.isPending) return <PageLoading title="CCS News" />
  if (page.isError) return <ViewState kind="error" title={storyId ? "This story isn't available" : "CCS News didn't load"} description={page.error.message} actions={<Button variant="secondary" onPress={() => void page.refetch()}>Try again</Button>} />
  const data = page.data.data
  return storyId ? <StoryDetail story={object(data.record)} scope={scopeOf(data)} /> : <NewsList data={data} />
}
