import { BookOpen, Files } from 'lucide-react'
import type { WebFacet } from '../../web/host.ts'
import { Artifacts, Skills } from './library.tsx'
import './library.css'

export default {
  page: {
    artifacts: { icon: Files, render: () => <Artifacts /> },
    skills: { icon: BookOpen, render: () => <Skills /> },
  },
} satisfies WebFacet
