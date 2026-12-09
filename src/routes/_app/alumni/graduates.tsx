import { createFileRoute } from '@tanstack/react-router'

import { GraduatesPage } from '@/components/app/alumni'
import { RoutePermission } from '@/components/app/guards'

export const Route = createFileRoute('/_app/alumni/graduates')({
  beforeLoad: ({ context }) => RoutePermission(context.queryClient, 'P60'),
  component: GraduatesPage,
})
