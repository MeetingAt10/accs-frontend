import { createFileRoute } from '@tanstack/react-router'

import { RequestFormsPage } from '@/components/app/requests'
import { RoutePermission } from '@/components/app/guards'

export const Route = createFileRoute('/_app/requests/forms')({
  beforeLoad: ({ context }) => RoutePermission(context.queryClient, 'P63'),
  component: RequestFormsPage,
})
