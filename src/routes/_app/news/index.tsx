import { createFileRoute } from '@tanstack/react-router'

import { RoutePermission } from '@/components/app/guards'
import { NewsPage } from '@/components/app/news'

export const Route = createFileRoute('/_app/news/')({
  beforeLoad: ({ context }) => RoutePermission(context.queryClient, 'P64'),
  component: () => <NewsPage />,
})
