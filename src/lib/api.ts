export type Role =
  | 'student'
  | 'organization'
  | 'professor'
  | 'staff'
  | 'chair'
  | 'dean'
  | 'administrator'
  | 'secretary'
  | 'alumni'

export interface SessionUser {
  id: string
  name: string
  email: string
  username?: string
  roles: Role[]
  program?: string
  section?: string
  office?: string
  organizationId?: string
  restrictions: string[]
  title?: string
  /** True until the person replaces the temporary username and password they were given. */
  mustChangeCredentials?: boolean
}

export interface Session {
  user: SessionUser
  permissions: string[]
  allowedPages: string[]
  /** The name of each role, for example "System Admin". */
  roleLabels?: Record<string, string>
}

export interface PageEnvelope {
  pageId: string
  title: string
  scope: string
  data: Record<string, unknown>
}

export interface ActionResult {
  ok: true
  message: string
  record?: unknown
}

export interface FieldError {
  path: string
  message: string
}

export class ApiError extends Error {
  readonly code?: string
  readonly fields?: FieldError[]

  constructor(message: string, readonly status: number, readonly details?: unknown) {
    super(message)
    this.name = 'ApiError'
    const body = details as { code?: unknown; fields?: unknown } | undefined
    if (typeof body?.code === 'string') this.code = body.code
    if (Array.isArray(body?.fields)) this.fields = body.fields as FieldError[]
  }
}

/** A plain description of a failed request: the server's own message, or a network-error fallback. */
export const apiErrorText = (error: unknown) =>
  error instanceof ApiError ? error.message : "Can't reach ACCS right now. Check your connection and try again."

const baseUrl = import.meta.env.VITE_API_URL ?? '/api'

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(baseUrl + path, {
    ...init,
    credentials: 'include',
    headers: {
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  })
  const body = response.status === 204 ? undefined : await response.json().catch(() => undefined)
  if (!response.ok) {
    const message = typeof body?.message === 'string'
      ? body.message
      : typeof body?.error === 'string'
        ? body.error
        : 'The request could not be completed.'
    throw new ApiError(message, response.status, body)
  }
  return body as T
}

export const getSession = () => request<Session>('/session')

/** One search result: what it is called, a short line under it, and where it opens. */
export type SearchHit = { id: string; title: string; sub?: string; href: string }
/** The top search (MeetingAt10/accs-backend, decided 16 November 2026): only what the signed-in person may open. */
export type SearchResults = { query: string; groups: Record<'posts' | 'spaces' | 'people' | 'cases' | 'records', SearchHit[]> }
export const searchAll = (q: string) => request<SearchResults>('/search?q=' + encodeURIComponent(q))

const post = <T>(path: string, body: unknown) =>
  request<T>(path, { method: 'POST', body: JSON.stringify(body) })

export const signIn = (input: { emailOrId: string; password: string; remember?: boolean }) =>
  post<Session>('/auth/sign-in', input)

type Done = { ok: true; message: string }
type Recorded<T> = Done & { record: T }

export const forgotPassword = (input: { emailOrId: string }) => post<Done>('/auth/forgot-password', input)

export const resetPassword = (input: { emailOrId: string; code: string; password: string }) =>
  post<Done>('/auth/reset-password', input)

export const changePassword = (input: { currentPassword: string; password: string }) =>
  post<Done>('/auth/change-password', input)

/** Replaces the temporary username and password. Answers with the new session. */
export const completeFirstLogin = (input: { password: string; currentPassword?: string; username?: string }) =>
  post<Session>('/auth/complete-first-login', input)

export const signOut = () =>
  request<{ ok: true; message: string }>('/auth/sign-out', { method: 'POST', body: '{}' })

export function getPage(pageId: string, recordId?: string, filters = '') {
  const params = new URLSearchParams(filters)
  if (recordId) params.set('id', recordId)
  const query = params.size ? '?' + params.toString() : ''
  return request<PageEnvelope>('/pages/' + encodeURIComponent(pageId) + query)
}

export interface PageAction {
  action: string
  recordId?: string
  payload?: Record<string, unknown>
  reason?: string
}

export function performPageAction(pageId: string, action: PageAction) {
  return request<ActionResult>('/pages/' + encodeURIComponent(pageId) + '/actions', {
    method: 'POST',
    body: JSON.stringify(action),
  })
}

// --- Accounts. The dean activates the secretary, who creates and manages everyone else. ---

export type Program = 'BSIT' | 'BSCS' | 'BSIS'
export type AccountType = 'secretary' | 'faculty' | 'advisor' | 'chair' | 'student'

export interface AccountSummary {
  id: string
  name: string
  email: string
  roles: Role[]
  program?: string
  section?: string
  year?: number
  studentId?: string
  adviserId?: string
  active: boolean
  mustChangeCredentials?: boolean
}

export interface AccountTypeRow {
  type: AccountType
  label: string
  active: number
  inactive: number
  canManage: boolean
}

export interface FacultyAccount extends AccountSummary {
  advisorYears: number[]
  chairProgram: string | null
}

export interface Credentials {
  username: string
  temporaryPassword: string
}

export interface Invite {
  sent: boolean
  signInUrl: string
}

/** A new account with the temporary sign-in details the server shows only once. */
export interface Provisioned {
  account: AccountSummary
  credentials: Credentials
  invite: Invite
}

/** One row of a batch: created, or refused with a reason. `index` is the row's place in the request. */
export type RowResult =
  | ({ index: number; status: 'created' } & Provisioned)
  | { index: number; status: 'error'; code: string; error: string; fields?: FieldError[] }

export interface BatchResult {
  created: number
  failed: number
  results: RowResult[]
}

export interface NewFaculty {
  name: string
  email: string
  program: Program
}

export interface NewStudent extends NewFaculty {
  studentId: string
  year: number
  section: string
}

const queryString = (params: Record<string, string | undefined>) => {
  const search = new URLSearchParams(Object.entries(params).filter((entry): entry is [string, string] => !!entry[1]))
  return search.size ? '?' + search.toString() : ''
}

const put = <T>(path: string, body: unknown) => request<T>(path, { method: 'PUT', body: JSON.stringify(body) })

export const getAccountTypes = () => request<{ types: AccountTypeRow[]; secretary?: AccountSummary }>('/accounts/types')

export const activateSecretary = (input: { name?: string; email?: string }) =>
  post<Recorded<Provisioned>>('/accounts/secretary/activate', input)

export const setAccountActive = (id: string, active: boolean) =>
  post<Recorded<{ id: string; active: boolean }>>('/accounts/' + encodeURIComponent(id) + '/active', { active })

/** Year level and/or section for many students; the server checks each one and changes all or none. */
export const enrollStudents = (input: { ids: string[]; year?: number; section?: string }) =>
  post<Recorded<{ ids: string[] }>>('/accounts/students/enroll', input)

/** The first 200 matches; `total` is the full count. */
export const listAccounts = (filters: { role?: Role; q?: string } = {}) =>
  request<{ accounts: AccountSummary[]; total: number }>('/accounts' + queryString(filters))

export const listFaculty = (filters: { q?: string; program?: Program } = {}) =>
  request<{ faculty: FacultyAccount[] }>('/accounts/faculty' + queryString(filters))

export const createFaculty = (faculty: NewFaculty[]) => post<Recorded<BatchResult>>('/accounts/faculty', { faculty })

/** At most 25 students per request. */
export const createStudents = (students: NewStudent[]) => post<Recorded<BatchResult>>('/accounts/students', { students })

/** A new organization and its account; the student becomes its President (19 November 2026). */
export const createOrganization = (input: { name: string; description: string; email: string; presidentId: string }) =>
  post<Recorded<Provisioned & { organization: { id: string; name: string; president: { id: string; name: string } } }>>('/accounts/organizations', input)

export const getAdvisors = () =>
  request<{ advisors: { yearLevel: number; faculty: AccountSummary[] }[] }>('/accounts/advisors')

export const setAdvisors = (yearLevel: number, facultyIds: string[]) =>
  put<Recorded<{ yearLevel: number; facultyIds: string[]; studentsUpdated: number }>>('/accounts/advisors/' + yearLevel, { facultyIds })

export const setChair = (program: Program, facultyId: string) =>
  put<Recorded<{ program: Program; chairId: string; previousChairIds: string[] }>>('/accounts/chairs/' + program, { facultyId })

/** A class material file the API is waiting for, and the signed address to send it to. */
export type MaterialUpload = {
  material: { id: string; title: string; fileName?: string; status?: string }
  upload: { url: string; method: 'PUT'; headers: Record<string, string>; expiresInSeconds: number }
}

/** Starts a class material file upload (MeetingAt10/accs-backend#77). */
export const startMaterialUpload = (input: { spaceId: string; title: string; note?: string; fileName: string; contentType: string; size: number }) =>
  post<Recorded<MaterialUpload>>('/materials/uploads', input)

/** Confirms a material file once it has been sent to the signed address. */
export const completeMaterialUpload = (id: string) =>
  post<Recorded<Record<string, unknown>>>('/materials/' + encodeURIComponent(id) + '/complete', {})

/** Sends the file itself to the signed storage address. The address carries its own credentials, so no cookies go with it. */
export async function sendMaterialFile(upload: MaterialUpload['upload'], file: File) {
  const headers = Object.fromEntries(Object.entries(upload.headers).filter(([name]) => name.toLowerCase() !== 'content-length'))
  const response = await fetch(upload.url, { method: upload.method, headers, body: file })
  if (!response.ok) throw new ApiError("The file couldn't be uploaded. Try again.", response.status)
}

/** Starts a capstone PDF upload for a paper (Capstone Archive, P55). */
export const startPaperUpload = (paperId: string, input: { fileName: string; contentType: string; size: number }) =>
  post<Recorded<{ upload: MaterialUpload['upload']; file: { fileName: string; size: number } }>>('/archive/papers/' + encodeURIComponent(paperId) + '/upload', input)

/** Confirms a capstone PDF once it has been sent to the signed address. */
export const completePaperUpload = (paperId: string) =>
  post<Recorded<Record<string, unknown>>>('/archive/papers/' + encodeURIComponent(paperId) + '/upload/complete', {})

/** Opens a capstone PDF: the API checks access, then redirects to a short-lived link. */
export const paperFilePath = (paperId: string, inline = false) => `${baseUrl}/archive/papers/${encodeURIComponent(paperId)}/file${inline ? '?inline=1' : ''}`

/** Starts a cover picture upload for a CCS News story (P64). */
export const startCoverUpload = (storyId: string, input: { fileName: string; contentType: string; size: number }) =>
  post<Recorded<{ upload: MaterialUpload['upload']; file: { fileName: string; size: number } }>>('/news/' + encodeURIComponent(storyId) + '/cover', input)
/** Confirms a cover picture once it has been sent to the signed address. */
export const completeCoverUpload = (storyId: string) =>
  post<Recorded<Record<string, unknown>>>('/news/' + encodeURIComponent(storyId) + '/cover/complete', {})
/** A story's cover picture: the API checks access, then redirects to a short-lived link. */
export const newsCoverPath = (storyId: string) => `${baseUrl}/news/${encodeURIComponent(storyId)}/cover`
/** A file a filer uploaded for a request (Request Forms, P61). It is held for them until a request is submitted with it. */
export type RequestFileInfo = { id: string; fileName: string; contentType: string; size: number }
/** Starts a request attachment upload. */
export const startRequestUpload = (input: { fileName: string; contentType: string; size: number }) =>
  post<Recorded<{ upload: MaterialUpload['upload']; file: RequestFileInfo }>>('/requests/files', input)
/** Confirms a request attachment once it has been sent to the signed address. */
export const completeRequestUpload = (fileId: string) =>
  post<Recorded<RequestFileInfo>>('/requests/files/' + encodeURIComponent(fileId) + '/complete', {})
/** Removes an uploaded file that is not on a request yet. */
export const removeRequestUpload = (fileId: string) =>
  request<Done>('/requests/files/' + encodeURIComponent(fileId), { method: 'DELETE' })
/** Opens a request's file: the API checks access, then redirects to a short-lived link. */
export const requestFilePath = (requestId: string, fileId: string, inline = false) => `${baseUrl}/requests/${encodeURIComponent(requestId)}/files/${encodeURIComponent(fileId)}${inline ? '?inline=1' : ''}`

/** A file sent with a message (MeetingAt10/accs-backend#90). */
export type MessageFile = { id: string; fileName: string; contentType: string; size: number }

/**
 * Uploads one file for a message: asks for a signed address, then sends the file there. The message names it by `id`.
 * Posts use `/uploads`, which also takes MP4 and WebM videos.
 */
export async function uploadMessageFile(file: File, contentType = file.type, path: '/messages/uploads' | '/uploads' = '/messages/uploads'): Promise<MessageFile> {
  const started = await post<Recorded<{ attachment: MessageFile; upload: MaterialUpload['upload'] }>>(path, { fileName: file.name, contentType, size: file.size })
  await sendMaterialFile(started.record.upload, file)
  return started.record.attachment
}

/** Downloads a class material file (the API checks access, then redirects to a short-lived link). On the API's own origin. */
export const materialFilePath = (materialId: string) => `${baseUrl}/materials/${encodeURIComponent(materialId)}/file`

/** Downloads a file from a conversation (the API checks membership, then redirects to a short-lived link). */
export const messageFilePath = (threadId: string, messageId: string, fileId: string) =>
  `${baseUrl}/threads/${encodeURIComponent(threadId)}/messages/${encodeURIComponent(messageId)}/files/${encodeURIComponent(fileId)}`

/** A short-lived link that shows a picture in the browser. */
export const messageFileLink = async (threadId: string, messageId: string, fileId: string) =>
  (await request<Recorded<{ url: string }>>(messageFilePath(threadId, messageId, fileId).slice(baseUrl.length) + '?inline=1&format=json')).record.url

/** Downloads a file from a post (the API checks the post can be read, then redirects to a short-lived link). */
export const postFilePath = (postId: string, fileId: string) =>
  `${baseUrl}/posts/${encodeURIComponent(postId)}/files/${encodeURIComponent(fileId)}`

/** A short-lived link that shows a post's picture or plays its video in the browser (a CloudFront signed URL when set up). */
export const postFileLink = async (postId: string, fileId: string) =>
  (await request<Recorded<{ url: string }>>(postFilePath(postId, fileId).slice(baseUrl.length) + '?inline=1&format=json')).record.url

/** Issues a password reset code for an account (System Admin, `role.manage`). The code is in the answer only. */
export const issueResetCode = (accountId: string) =>
  post<Recorded<{ code: string; expiresAt: string }>>('/admin/accounts/' + encodeURIComponent(accountId) + '/reset-code', {})

/** Ends every other session of the signed-in account; this one stays signed in. */
export const signOutOtherDevices = () => post<Done>('/auth/sign-out-others', {})

/** Sets the signed-in person's profile photo (a data URL the browser already resized), or removes it with null. */
export const setProfilePhoto = (photo: string | null) => performPageAction('P39', { action: 'setProfilePhoto', payload: { photo } })
