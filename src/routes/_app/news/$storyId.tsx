import { createFileRoute } from '@tanstack/react-router'

import { RoutePermission } from '@/components/app/guards'
import { NewsPage } from '@/components/app/news'

export const Route = createFileRoute('/_app/news/$storyId')({
  beforeLoad: ({ context }) => RoutePermission(context.queryClient, 'P64'),
  component: function Story() {
    const { storyId } = Route.useParams()
    return <NewsPage key={storyId} storyId={storyId} />
  },
})
