import { createFileRoute } from '@tanstack/react-router'

import { AlumniDirectoryPage } from '@/components/app/alumni'
import { RoutePermission } from '@/components/app/guards'

export const Route = createFileRoute('/_app/alumni/')({
  beforeLoad: ({ context }) => RoutePermission(context.queryClient, 'P58'),
  component: AlumniDirectoryPage,
})
