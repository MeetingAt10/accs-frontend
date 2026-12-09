import { createFileRoute } from '@tanstack/react-router'

import { RequestQueuePage } from '@/components/app/requests'
import { RoutePermission } from '@/components/app/guards'

export const Route = createFileRoute('/_app/requests/queue')({
  beforeLoad: ({ context }) => RoutePermission(context.queryClient, 'P62'),
  component: RequestQueuePage,
})
