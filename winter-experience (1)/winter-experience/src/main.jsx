import { createRoot } from 'react-dom/client'
import { useEffect, useState } from 'react'
import './styles.css'
import Experience from './Experience'
import Admin from './Admin'
import { supabase } from './supabase'
import { merge } from './content'

// Public page: loads ONLY the published ('live') row. Falls back to the built-in
// defaults when Supabase is not configured, the row is empty, or the request fails.
function Public() {
  const [content, setContent] = useState(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      if (!supabase) return merge()
      try {
        const { data } = await supabase.from('site_content').select('content').eq('id', 'live').maybeSingle()
        return merge(data && data.content)
      } catch {
        return merge()
      }
    }

    load().then((c) => {
      if (!cancelled) setContent(c)
    })
    return () => {
      cancelled = true
    }
  }, [])

  return content ? <Experience content={content} /> : <div className="boot">Wrapping your gift&hellip;</div>
}

const isAdmin = location.pathname.startsWith('/admin')

createRoot(document.getElementById('root')).render(isAdmin ? <Admin /> : <Public />)
