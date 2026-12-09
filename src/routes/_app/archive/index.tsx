import { createFileRoute } from '@tanstack/react-router'

import { ArchivePage } from '@/components/app/archive'
import { RoutePermission } from '@/components/app/guards'

export const Route = createFileRoute('/_app/archive/')({
  beforeLoad: ({ context }) => RoutePermission(context.queryClient, 'P55'),
  component: () => <ArchivePage />,
})
