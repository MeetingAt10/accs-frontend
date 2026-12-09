import { createFileRoute } from '@tanstack/react-router'

import { BorrowPage } from '@/components/app/lab'
import { RoutePermission } from '@/components/app/guards'

export const Route = createFileRoute('/_app/lab/borrow')({
  beforeLoad: ({ context }) => RoutePermission(context.queryClient, 'P57'),
  component: BorrowPage,
})
