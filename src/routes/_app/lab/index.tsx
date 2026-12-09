import { createFileRoute } from '@tanstack/react-router'

import { LabPage } from '@/components/app/lab'
import { RoutePermission } from '@/components/app/guards'

export const Route = createFileRoute('/_app/lab/')({
  beforeLoad: ({ context }) => RoutePermission(context.queryClient, 'P56'),
  component: LabPage,
})
