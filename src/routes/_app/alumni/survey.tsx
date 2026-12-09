import { createFileRoute } from '@tanstack/react-router'

import { TracerSurveyPage } from '@/components/app/alumni'
import { RoutePermission } from '@/components/app/guards'

export const Route = createFileRoute('/_app/alumni/survey')({
  beforeLoad: ({ context }) => RoutePermission(context.queryClient, 'P59'),
  component: TracerSurveyPage,
})
