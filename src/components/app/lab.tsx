import { Alert, Button, Checkbox, DatePicker, Modal, ModalActions, ModalBody, Search, Select, SelectOption, Tab, TabList, TabPanel, Tabs, TextArea, TextField, ViewState } from '@meetingat10/design-system/react'
import { parseDate } from '@internationalized/date'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'

import { campusToday } from '@/lib/campus-date'
import { formatDate, formatDateTime } from '@/lib/format'
import { keepFilteredPage, pageQuery } from '@/lib/queries'
import { Empty, Kpi, Kpis, PageHeader, Panel, StatusChip, type Tone } from '@/components/app/page-shell'
import { PagedList } from '@/components/app/paging'
import { PageLoading } from '@/components/app/skeleton-page'
import { fieldError, formError, items, object, text, texts, useFilters, useServiceAction, type Item } from '@/components/app/service-kit'
import './services.css'

// Lab Equipment (proposal portal, 9 December 2026). The CCS laboratory staff keep the equipment and decide loans on P56;
// students, organizations and faculty borrow on P57. Requested, approved (reserved), handed over (borrowed), returned.

const itemTone: Record<string, Tone> = { available: 'ok', reserved: 'info', borrowed: 'accent', repair: 'warn', retired: 'neutral' }
const itemLabel: Record<string, string> = { available: 'Available', reserved: 'Reserved', borrowed: 'Borrowed', repair: 'Under repair', retired: 'Retired' }
const loanTone: Record<string, Tone> = { requested: 'info', approved: 'accent', borrowed: 'accent', returned: 'ok', rejected: 'danger', cancelled: 'neutral' }
const loanLabel: Record<string, string> = { requested: 'Waiting for approval', approved: 'Approved, ready for pickup', borrowed: 'Borrowed', returned: 'Returned', rejected: 'Not approved', cancelled: 'Cancelled' }
const dates = (loan: Item) => `${formatDate(loan.from)} to ${formatDate(loan.due)}`
const LoanStatus = ({ loan }: { loan: Item }) => loan.overdue ? <StatusChip tone="danger">Overdue since {formatDate(loan.due)}</StatusChip> : <StatusChip tone={loanTone[text(loan.status)]}>{loanLabel[text(loan.status)] ?? text(loan.status)}</StatusChip>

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

type Open = { kind: 'reject' | 'return' | 'damage' | 'retire' | 'repair' | 'edit' | 'add'; target?: Item; repair?: Item } | null

function StaffDialogs({ open, close, categories }: { open: Open; close: () => void; categories: string[] }) {
  const action = useServiceAction('P56')
  const [reason, setReason] = useState('')
  const [condition, setCondition] = useState('Good')
  const [outcome, setOutcome] = useState('fixed')
  const target = open?.target ?? {}
  const [form, setForm] = useState<Item>(() => ({ tag: text(target.tag), name: text(target.name), category: text(target.category, categories[0]), location: text(target.location), condition: text(target.condition, 'Good'), borrowable: target.borrowable !== false, notes: text(target.notes) }))
  if (!open) return null
  const run = (name: string, payload: Item, recordId = text(target.id)) => action.mutate({ action: name, ...(recordId ? { recordId } : {}), payload }, { onSuccess: close })
  const err = (path: string) => fieldError(action.error, path)
  const common = { pending: action.isPending, error: action.error, onClose: close }
  switch (open.kind) {
    case 'reject':
      return <Dialog {...common} title="Reject this request?" confirm="Reject" disabled={reason.trim().length < 2} onSubmit={() => run('rejectLoan', { reason })}>
        <p className="sv-hint">{text(object(target.borrower).name)} · {text(object(target.equipment).name)} · {dates(target)}</p>
        <TextArea label="Why? The borrower sees this." isRequired value={reason} onChange={setReason} maxLength={500} isInvalid={!!err('reason')} errorMessage={err('reason')} />
      </Dialog>
    case 'return':
      return <Dialog {...common} title="Mark as returned" confirm="Returned" onSubmit={() => run('returnLoan', { condition, ...(reason.trim() ? { note: reason } : {}) })}>
        <p className="sv-hint">{text(object(target.equipment).name)} ({text(object(target.equipment).tag)}) from {text(object(target.borrower).name)}</p>
        <Select label="Condition it came back in" selectedKey={condition} onSelectionChange={(key) => setCondition(String(key))}>
          <SelectOption id="Good">Good</SelectOption><SelectOption id="Fair">Fair</SelectOption><SelectOption id="Damaged">Damaged (opens a repair)</SelectOption>
        </Select>
        <TextArea label={condition === 'Damaged' ? 'What is damaged?' : 'Note (optional)'} value={reason} onChange={setReason} maxLength={500} />
      </Dialog>
    case 'damage':
      return <Dialog {...common} title="Report damage" confirm="Report" disabled={reason.trim().length < 2} onSubmit={() => run('reportDamage', { description: reason })}>
        <p className="sv-hint">{text(target.name)} ({text(target.tag)}) goes under repair and can't be borrowed. Anyone who reserved it is told.</p>
        <TextArea label="What is damaged?" isRequired value={reason} onChange={setReason} maxLength={500} isInvalid={!!err('description')} errorMessage={err('description')} />
      </Dialog>
    case 'retire':
      return <Dialog {...common} title="Retire this item?" confirm="Retire" disabled={reason.trim().length < 2} onSubmit={() => run('retireEquipment', { reason })}>
        <p className="sv-hint">{text(target.name)} ({text(target.tag)}) stops showing for borrowing. Its history is kept.</p>
        <TextArea label="Why?" isRequired value={reason} onChange={setReason} maxLength={500} isInvalid={!!err('reason')} errorMessage={err('reason')} />
      </Dialog>
    case 'repair':
      return <Dialog {...common} title="Close the repair" confirm="Save" disabled={reason.trim().length < 2} onSubmit={() => run('resolveRepair', { repairId: text(open.repair?.id), outcome, resolution: reason })}>
        <p className="sv-hint">{text(target.name)} ({text(target.tag)}): {text(open.repair?.description)}</p>
        <Select label="Outcome" selectedKey={outcome} onSelectionChange={(key) => setOutcome(String(key))}>
          <SelectOption id="fixed">Fixed: it can be borrowed again</SelectOption><SelectOption id="writtenOff">Written off: retire it</SelectOption>
        </Select>
        <TextArea label="What was done?" isRequired value={reason} onChange={setReason} maxLength={500} isInvalid={!!err('resolution')} errorMessage={err('resolution')} />
      </Dialog>
    default: {
      const set = (name: string) => (value: unknown) => setForm((current) => ({ ...current, [name]: value }))
      const editing = open.kind === 'edit'
      return <Dialog {...common} title={editing ? 'Edit item' : 'Add an item'} confirm={editing ? 'Save' : 'Add'} disabled={!text(form.tag).trim() || !text(form.name).trim() || !text(form.location).trim()}
        onSubmit={() => run('saveEquipment', { tag: form.tag, name: form.name, category: form.category, location: form.location, condition: form.condition, borrowable: form.borrowable, ...(text(form.notes).trim() ? { notes: form.notes } : {}) }, editing ? text(target.id) : '')}>
        <div className="sv-grid">
          <TextField label="Property tag" isRequired value={text(form.tag)} onChange={set('tag')} maxLength={40} isInvalid={!!err('tag')} errorMessage={err('tag')} />
          <Select label="Category" selectedKey={text(form.category)} onSelectionChange={(key) => set('category')(String(key))}>
            {categories.map((entry) => <SelectOption id={entry} key={entry}>{entry}</SelectOption>)}
          </Select>
        </div>
        <TextField label="Name" isRequired value={text(form.name)} onChange={set('name')} maxLength={120} isInvalid={!!err('name')} errorMessage={err('name')} />
        <TextField label="Kept at" isRequired value={text(form.location)} onChange={set('location')} maxLength={80} isInvalid={!!err('location')} errorMessage={err('location')} />
        {!editing && (
          <Select label="Condition" selectedKey={text(form.condition)} onSelectionChange={(key) => set('condition')(String(key))}>
            <SelectOption id="Good">Good</SelectOption><SelectOption id="Fair">Fair</SelectOption><SelectOption id="Damaged">Damaged (starts under repair)</SelectOption>
          </Select>
        )}
        <Checkbox isSelected={form.borrowable === true} onChange={set('borrowable')}>Can be borrowed out of the laboratory</Checkbox>
        <TextArea label="Notes" value={text(form.notes)} onChange={set('notes')} maxLength={500} />
      </Dialog>
    }
  }
}

function LoanRow({ loan, children }: { loan: Item; children?: React.ReactNode }) {
  const borrower = object(loan.borrower)
  const item = object(loan.equipment)
  return (
    <li className="accs-row sv-row sv-row--split">
      <div>
        <p className="sv-row__title">{text(item.name)} <span className="sv-hint">{text(item.tag)}</span></p>
        <p className="sv-hint">{text(borrower.name)}{text(borrower.role) ? ` (${text(borrower.role)})` : ''} · {dates(loan)} · {text(loan.purpose)}</p>
        <LoanStatus loan={loan} />
      </div>
      {children && <div className="sv-actions">{children}</div>}
    </li>
  )
}

function LabScreen({ data }: { data: Item }) {
  const action = useServiceAction('P56')
  const filters = useFilters()
  const [open, setOpen] = useState<Open>(null)
  const [tab, setTab] = useState('requests')
  const stats = object(data.stats)
  const equipment = items(data.equipment)
  const list = (key: string) => items(data[key])
  const categories = texts(data.categories)
  return (
    <div className="accs-stack">
      <PageHeader title="Lab Equipment" description="Equipment of the CCS laboratories, borrow requests, loans and repairs." actions={<Button onPress={() => setOpen({ kind: 'add' })}>Add an item</Button>} />
      <Kpis label="Laboratory at a glance">
        <Kpi label="Waiting requests" value={text(stats.waiting, '0')} />
        <Kpi label="Out on loan" value={text(stats.borrowed, '0')} />
        <Kpi label="Overdue" value={text(stats.overdue, '0')} note={Number(stats.overdue) ? 'Borrowers are reminded daily' : undefined} />
        <Kpi label="Available to borrow" value={text(stats.available, '0')} note={`of ${text(stats.items, '0')} items`} />
        <Kpi label="Under repair" value={text(stats.inRepair, '0')} />
      </Kpis>
      {action.error && <Alert tone="danger" title="Not done">{formError(action.error) ?? 'Check the details.'}</Alert>}
      <Tabs selectedKey={tab} onSelectionChange={(key) => setTab(String(key))}>
        <TabList aria-label="Lab Equipment">
          <Tab id="requests">Requests ({list('requests').length})</Tab>
          <Tab id="pickup">To hand over ({list('toHandOver').length})</Tab>
          <Tab id="out">Out on loan ({list('borrowed').length})</Tab>
          <Tab id="equipment">Equipment</Tab>
          <Tab id="history">History</Tab>
        </TabList>
        <TabPanel id="requests">
          <Panel flush title="Waiting for approval">
            {list('requests').length ? <ul className="accs-rows">{list('requests').map((loan) => (
              <LoanRow key={text(loan.id)} loan={loan}>
                <Button size="sm" loading={action.isPending && action.variables?.recordId === text(loan.id)} onPress={() => action.mutate({ action: 'approveLoan', recordId: text(loan.id) })}>Approve</Button>
                <Button size="sm" variant="secondary" onPress={() => setOpen({ kind: 'reject', target: loan })}>Reject</Button>
              </LoanRow>))}</ul> : <Empty title="No waiting requests">New borrow requests show here.</Empty>}
          </Panel>
        </TabPanel>
        <TabPanel id="pickup">
          <Panel flush title="Approved, waiting for pickup">
            {list('toHandOver').length ? <ul className="accs-rows">{list('toHandOver').map((loan) => (
              <LoanRow key={text(loan.id)} loan={loan}>
                <Button size="sm" onPress={() => action.mutate({ action: 'handOverLoan', recordId: text(loan.id) })}>Hand over</Button>
                <Button size="sm" variant="secondary" onPress={() => setOpen({ kind: 'reject', target: loan })}>Cancel the approval</Button>
              </LoanRow>))}</ul> : <Empty title="Nothing to hand over">Approved requests show here until the item is picked up.</Empty>}
          </Panel>
        </TabPanel>
        <TabPanel id="out">
          <Panel flush title="Out on loan">
            {list('borrowed').length ? <ul className="accs-rows">{list('borrowed').map((loan) => (
              <LoanRow key={text(loan.id)} loan={loan}>
                <Button size="sm" onPress={() => setOpen({ kind: 'return', target: loan })}>Mark returned</Button>
              </LoanRow>))}</ul> : <Empty title="Nothing is out">Borrowed items show here until they come back.</Empty>}
          </Panel>
        </TabPanel>
        <TabPanel id="equipment">
          <div className="sv-filters">
            <Search label="Search equipment" placeholder="Tag, name, place" defaultValue={filters.get('q')} onSubmit={(value) => filters.set('q', value.trim())} onClear={() => filters.set('q', '')} />
            <Select label="Category" selectedKey={filters.get('category') || 'all'} onSelectionChange={(key) => filters.set('category', key === 'all' ? '' : String(key))}>
              {[<SelectOption id="all" key="all">All categories</SelectOption>, ...categories.map((entry) => <SelectOption id={entry} key={entry}>{entry}</SelectOption>)]}
            </Select>
            <Select label="Status" selectedKey={filters.get('status') || 'all'} onSelectionChange={(key) => filters.set('status', key === 'all' ? '' : String(key))}>
              {[<SelectOption id="all" key="all">Any status</SelectOption>, ...Object.entries(itemLabel).map(([id, label]) => <SelectOption id={id} key={id}>{label}</SelectOption>)]}
            </Select>
          </div>
          <Panel flush title="Equipment" action={<span className="accs-mono">{equipment.length}</span>}>
            {equipment.length ? (
              <PagedList items={equipment} noun="items" resetKey={filters.raw}>
                {(shown) => <ul className="accs-rows">{shown.map((item) => {
                  const openRepairs = items(item.repairs).filter((repair) => repair.status === 'open')
                  const booked = items(item.booked)
                  return (
                    <li key={text(item.id)} className="accs-row sv-row sv-row--split">
                      <div>
                        <p className="sv-row__title">{text(item.name)} <span className="sv-hint">{text(item.tag)}</span></p>
                        <p className="sv-hint">{text(item.category)} · {text(item.location)} · Condition: {text(item.condition)}{item.borrowable === false ? ' · Stays in the laboratory' : ''}</p>
                        <StatusChip tone={itemTone[text(item.status)]}>{itemLabel[text(item.status)]}</StatusChip>
                        {booked.map((entry) => <p key={text(entry.loanId)} className="sv-hint">{entry.status === 'borrowed' ? 'With' : 'Reserved for'} {text(entry.borrower)}, {formatDate(entry.from)} to {formatDate(entry.due)}{entry.overdue ? ' (overdue)' : ''}</p>)}
                        {openRepairs.map((repair) => <p key={text(repair.id)} className="sv-warn">Repair: {text(repair.description)} (reported {formatDate(repair.reportedAt)})</p>)}
                        {text(item.notes) && <p className="sv-hint">{text(item.notes)}</p>}
                      </div>
                      {item.status !== 'retired' && (
                        <div className="sv-actions">
                          <Button size="sm" variant="secondary" onPress={() => setOpen({ kind: 'edit', target: item })}>Edit</Button>
                          {openRepairs.length > 0
                            ? <Button size="sm" onPress={() => setOpen({ kind: 'repair', target: item, repair: openRepairs[0] })}>Close repair</Button>
                            : item.status !== 'borrowed' && <Button size="sm" variant="secondary" onPress={() => setOpen({ kind: 'damage', target: item })}>Report damage</Button>}
                          {!booked.length && <Button size="sm" variant="secondary" onPress={() => setOpen({ kind: 'retire', target: item })}>Retire</Button>}
                        </div>
                      )}
                    </li>
                  )
                })}</ul>}
              </PagedList>
            ) : <Empty title="No item matches">Try other words or filters.</Empty>}
          </Panel>
        </TabPanel>
        <TabPanel id="history">
          <Panel flush title="Past loans">
            {list('history').length ? (
              <PagedList items={list('history')} noun="loans">
                {(shown) => <ul className="accs-rows">{shown.map((loan) => (
                  <LoanRow key={text(loan.id)} loan={loan}>
                    <span className="sv-hint">{items(loan.history).map((step) => `${text(step.action)} ${formatDateTime(step.at)}${text(step.note) ? ` (${text(step.note)})` : ''}`).join(' · ')}</span>
                  </LoanRow>))}</ul>}
              </PagedList>
            ) : <Empty title="No past loans yet" />}
          </Panel>
        </TabPanel>
      </Tabs>
      {open && <StaffDialogs key={`${open.kind}-${text(open.target?.id)}`} open={open} close={() => setOpen(null)} categories={categories} />}
    </div>
  )
}

function BorrowDialog({ item, rules, onClose }: { item: Item; rules: Item; onClose: () => void }) {
  const action = useServiceAction('P57')
  const [from, setFrom] = useState('')
  const [due, setDue] = useState('')
  const [purpose, setPurpose] = useState('')
  const maxDays = Number(rules.maxDays) || 14
  const err = (path: string) => fieldError(action.error, path)
  return (
    <Dialog title={`Borrow ${text(item.name)}`} confirm="Send request" pending={action.isPending} error={action.error} onClose={onClose}
      disabled={!from || !due || purpose.trim().length < 2}
      onSubmit={() => action.mutate({ action: 'requestLoan', payload: { equipmentId: text(item.id), from, due, purpose } }, { onSuccess: onClose })}>
      <p className="sv-hint">{text(item.tag)} · kept at {text(item.location)}. Borrow for up to {maxDays} days; the laboratory staff approve each request.</p>
      {items(item.booked).length > 0 && <p className="sv-hint">Already taken: {items(item.booked).map((entry) => `${formatDate(entry.from)} to ${formatDate(entry.due)}`).join(', ')}.</p>}
      <div className="sv-grid">
        <DatePicker label="Borrow on" isRequired minValue={campusToday()} onChange={(value) => setFrom(value?.toString() ?? '')} isInvalid={!!err('from')} errorMessage={err('from')} />
        <DatePicker label="Return by" isRequired minValue={from ? parseDate(from) : campusToday()} maxValue={from ? parseDate(from).add({ days: maxDays - 1 }) : undefined} onChange={(value) => setDue(value?.toString() ?? '')} isInvalid={!!err('due')} errorMessage={err('due')} />
      </div>
      <TextArea label="What is it for?" isRequired value={purpose} onChange={setPurpose} maxLength={300} isInvalid={!!err('purpose')} errorMessage={err('purpose')} />
    </Dialog>
  )
}

function BorrowScreen({ data }: { data: Item }) {
  const action = useServiceAction('P57')
  const filters = useFilters()
  const [borrowing, setBorrowing] = useState<Item | null>(null)
  const loans = items(data.loans)
  const current = loans.filter((loan) => ['requested', 'approved', 'borrowed'].includes(text(loan.status)))
  const past = loans.filter((loan) => !current.includes(loan))
  const equipment = items(data.equipment)
  const rules = object(data.rules)
  return (
    <div className="accs-stack">
      <PageHeader title="Borrow equipment" description={`Borrow laboratory equipment for a class, project or event. Up to ${text(rules.maxOpenLoans, '3')} requests and loans at a time, ${text(rules.maxDays, '14')} days each.`} />
      {action.error && <Alert tone="danger" title="Not done">{formError(action.error)}</Alert>}
      <Panel flush title="My requests and loans">
        {current.length ? <ul className="accs-rows">{current.map((loan) => (
          <li key={text(loan.id)} className="accs-row sv-row sv-row--split">
            <div>
              <p className="sv-row__title">{text(object(loan.equipment).name)} <span className="sv-hint">{text(object(loan.equipment).tag)}</span></p>
              <p className="sv-hint">{dates(loan)} · {text(loan.purpose)}</p>
              <LoanStatus loan={loan} />
            </div>
            {['requested', 'approved'].includes(text(loan.status)) && <div className="sv-actions"><Button size="sm" variant="secondary" onPress={() => action.mutate({ action: 'cancelLoan', recordId: text(loan.id) })}>Cancel</Button></div>}
          </li>))}</ul> : <Empty title="Nothing borrowed">Choose an item below to send a request.</Empty>}
      </Panel>
      <div className="sv-filters">
        <Search label="Search equipment" placeholder="Name, tag, category" defaultValue={filters.get('q')} onSubmit={(value) => filters.set('q', value.trim())} onClear={() => filters.set('q', '')} />
        <Select label="Category" selectedKey={filters.get('category') || 'all'} onSelectionChange={(key) => filters.set('category', key === 'all' ? '' : String(key))}>
          {[<SelectOption id="all" key="all">All categories</SelectOption>, ...texts(data.categories).map((entry) => <SelectOption id={entry} key={entry}>{entry}</SelectOption>)]}
        </Select>
      </div>
      <Panel flush title="Equipment" action={<span className="accs-mono">{equipment.length}</span>}>
        {equipment.length ? (
          <PagedList items={equipment} noun="items" resetKey={filters.raw}>
            {(shown) => <ul className="accs-rows">{shown.map((item) => (
              <li key={text(item.id)} className="accs-row sv-row sv-row--split">
                <div>
                  <p className="sv-row__title">{text(item.name)} <span className="sv-hint">{text(item.tag)}</span></p>
                  <p className="sv-hint">{text(item.category)} · {text(item.location)}{text(item.condition) === 'Fair' ? ' · Condition: fair' : ''}</p>
                  <StatusChip tone={itemTone[text(item.status)]}>{itemLabel[text(item.status)]}</StatusChip>
                  {items(item.booked).map((entry, index) => <p key={index} className="sv-hint">Taken {formatDate(entry.from)} to {formatDate(entry.due)}</p>)}
                </div>
                <div className="sv-actions">
                  <Button size="sm" isDisabled={item.status === 'repair'} onPress={() => setBorrowing(item)}>{item.status === 'repair' ? 'Under repair' : 'Borrow'}</Button>
                </div>
              </li>))}</ul>}
          </PagedList>
        ) : <Empty title="No item matches">Try other words or another category.</Empty>}
      </Panel>
      {past.length > 0 && (
        <Panel flush title="Past requests">
          <ul className="accs-rows">{past.slice(0, 10).map((loan) => {
            const reason = items(loan.history).find((step) => step.action === 'Rejected')
            return (
              <li key={text(loan.id)} className="accs-row sv-row">
                <p className="sv-row__title">{text(object(loan.equipment).name)}</p>
                <p className="sv-hint">{dates(loan)} · {text(loan.purpose)}{reason && text(reason.note) ? ` · Reason: ${text(reason.note)}` : ''}</p>
                <LoanStatus loan={loan} />
              </li>
            )
          })}</ul>
        </Panel>
      )}
      {borrowing && <BorrowDialog item={borrowing} rules={rules} onClose={() => setBorrowing(null)} />}
    </div>
  )
}

function usePage(pageId: string) {
  const filters = useFilters()
  return useQuery({ ...pageQuery(pageId, undefined, filters.raw), placeholderData: (previous, previousQuery) => keepFilteredPage(previousQuery?.queryKey, pageId) ? previous : undefined })
}

export function LabPage() {
  const page = usePage('P56')
  if (page.isPending) return <PageLoading title="Lab Equipment" />
  if (page.isError) return <ViewState kind="error" title="Lab Equipment didn't load" description={page.error.message} actions={<Button variant="secondary" onPress={() => void page.refetch()}>Try again</Button>} />
  return <LabScreen data={page.data.data} />
}

export function BorrowPage() {
  const page = usePage('P57')
  if (page.isPending) return <PageLoading title="Borrow equipment" />
  if (page.isError) return <ViewState kind="error" title="Borrowing didn't load" description={page.error.message} actions={<Button variant="secondary" onPress={() => void page.refetch()}>Try again</Button>} />
  return <BorrowScreen data={page.data.data} />
}
