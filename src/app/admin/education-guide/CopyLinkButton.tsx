'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { OutreachStatus } from '@/lib/education-guide/constants'

export function CopyLinkButton({ url, id, status }: { url: string; id: string; status: OutreachStatus }) {
  const router = useRouter()
  const [copied, setCopied] = useState(false)

  async function copy() {
    await navigator.clipboard.writeText(url)
    setCopied(true)
    if (status === 'not_contacted') {
      await fetch('/api/admin/education-guide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'mark_link_sent', id }),
      })
      router.refresh()
    }
    setTimeout(() => setCopied(false), 1500)
  }

  return (
    <button type="button" onClick={copy} className="text-[12px] font-semibold text-portal-blue hover:underline">
      {copied ? 'Copied' : 'Copy link'}
    </button>
  )
}
