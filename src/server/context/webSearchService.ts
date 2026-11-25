export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export class WebSearchService {
  async fetchUrlSummary(targetUrl: string): Promise<{ url: string; title: string; content: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const res = await fetch(targetUrl, {
        signal: controller.signal,
        headers: { 'User-Agent': 'FloatStudio-WebContext/1.0' },
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const html = await res.text();
      const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      const title = titleMatch ? stripHtml(titleMatch[1]) : targetUrl;
      const content = stripHtml(html).slice(0, 6000);
      return { url: targetUrl, title, content };
    } finally {
      clearTimeout(timer);
    }
  }

  async search(query: string, maxResults = 5): Promise<{ results: WebSearchResult[]; source: string }> {
    const clean = query.trim();
    if (!clean) return { results: [], source: 'empty' };

    // If user pasted a direct URL, fetch it directly
    if (/^https?:\/\//i.test(clean)) {
      try {
        const page = await this.fetchUrlSummary(clean);
        return {
          source: 'direct-fetch',
          results: [
            {
              title: page.title,
              url: page.url,
              snippet: page.content.slice(0, 1200),
            },
          ],
        };
      } catch (err: any) {
        return {
          source: 'direct-fetch-error',
          results: [{ title: clean, url: clean, snippet: `Failed to fetch URL: ${err.message}` }],
        };
      }
    }

    // Optional Tavily API if configured
    if (process.env.TAVILY_API_KEY) {
      try {
        const r = await fetch('https://api.tavily.com/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            api_key: process.env.TAVILY_API_KEY,
            query: clean,
            max_results: maxResults,
          }),
        });
        if (r.ok) {
          const data: any = await r.json();
          const results: WebSearchResult[] = (data.results || []).slice(0, maxResults).map((item: any) => ({
            title: item.title || item.url,
            url: item.url,
            snippet: item.content || '',
          }));
          return { results, source: 'tavily' };
        }
      } catch {
        // Fallback to DuckDuckGo HTML
      }
    }

    // Zero-key DuckDuckGo HTML fallback
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const ddgUrl = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(clean)}`;
      const res = await fetch(ddgUrl, {
        signal: controller.signal,
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; FloatStudio/1.0)',
        },
      });
      if (!res.ok) throw new Error(`Search HTTP ${res.status}`);
      const html = await res.text();

      const results: WebSearchResult[] = [];
      const linkRegex = /<a[^>]*class="result__a"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi;
      const snippetRegex = /<a[^>]*class="result__snippet"[^>]*>([\s\S]*?)<\/a>/gi;

      const links: Array<{ url: string; title: string }> = [];
      let m: RegExpExecArray | null;
      while ((m = linkRegex.exec(html)) !== null && links.length < maxResults) {
        let rawHref = m[1];
        const uddgMatch = rawHref.match(/uddg=([^&]+)/);
        if (uddgMatch) {
          try {
            rawHref = decodeURIComponent(uddgMatch[1]);
          } catch {
            // Keep original
          }
        }
        links.push({ url: rawHref, title: stripHtml(m[2]) });
      }

      const snippets: string[] = [];
      while ((m = snippetRegex.exec(html)) !== null && snippets.length < maxResults) {
        snippets.push(stripHtml(m[1]));
      }

      for (let i = 0; i < links.length; i++) {
        results.push({
          title: links[i].title,
          url: links[i].url,
          snippet: snippets[i] || '',
        });
      }

      return { results, source: 'duckduckgo' };
    } catch (err: any) {
      return {
        results: [
          {
            title: 'Web Search Unavailable',
            url: '',
            snippet: `Could not reach external search provider (${err.message}).`,
          },
        ],
        source: 'offline',
      };
    } finally {
      clearTimeout(timer);
    }
  }
}

export const webSearchService = new WebSearchService();
