import { createFileRoute } from '@tanstack/react-router'

import { RequestsPage } from '@/components/app/requests'
import { RoutePermission } from '@/components/app/guards'

export const Route = createFileRoute('/_app/requests/')({
  beforeLoad: ({ context }) => RoutePermission(context.queryClient, 'P61'),
  component: RequestsPage,
})
