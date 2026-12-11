import { Download } from 'lucide-react'
import { cn } from '@/lib/utils'

export default function ReceiptDownload({ href, orderNumber, className }) {
  return (
    <a
      href={href}
      download
      aria-label={`Download receipt (PDF) for order ${orderNumber}`}
      className={cn('inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium hover:underline', className)}
    >
      <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
      Download receipt (PDF)
    </a>
  )
}
