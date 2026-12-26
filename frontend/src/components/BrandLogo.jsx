import React from 'react'
import { Activity } from 'lucide-react'

export default function BrandLogo({ size = 'md', subtitle = 'Every Second Saves a Life' }) {
  const iconBox =
    size === 'sm' ? 'h-8 w-8 rounded-lg' : size === 'lg' ? 'h-12 w-12 rounded-2xl' : 'h-10 w-10 rounded-xl'
  const iconSize = size === 'sm' ? 'h-4 w-4' : size === 'lg' ? 'h-6 w-6' : 'h-5 w-5'
  const titleSize = size === 'sm' ? 'text-sm' : size === 'lg' ? 'text-2xl' : 'text-base'

  return (
    <div className="flex items-center gap-3 select-none">
      <div
        className={`relative flex shrink-0 items-center justify-center bg-gradient-to-br from-red-500 via-red-600 to-rose-700 shadow-[0_0_26px_rgba(239,68,68,0.45)] ${iconBox}`}
      >
        <Activity className={`${iconSize} text-white`} strokeWidth={2.6} />
        <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#080D18] bg-emerald-400" />
      </div>
      <div className="leading-tight">
        <div className={`font-extrabold tracking-tight text-white ${titleSize}`}>
          RESQ<span className="text-red-500">-NOW</span>
        </div>
        {subtitle && (
          <p className="text-[10px] font-medium tracking-wider uppercase text-slate-400">
            {subtitle}
          </p>
        )}
      </div>
    </div>
  )
}
