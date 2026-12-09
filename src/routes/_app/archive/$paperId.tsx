import { createFileRoute } from '@tanstack/react-router'

import { ArchivePage } from '@/components/app/archive'
import { RoutePermission } from '@/components/app/guards'

export const Route = createFileRoute('/_app/archive/$paperId')({
  beforeLoad: ({ context }) => RoutePermission(context.queryClient, 'P55'),
  component: function Paper() {
    const { paperId } = Route.useParams()
    return <ArchivePage key={paperId} paperId={paperId} />
  },
})
