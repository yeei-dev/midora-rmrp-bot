/** Поиск вердикта в постах темы. */
export function extractVerdict(posts: ThreadPost[]): string | null {
  return extractVerdictInfo(posts)?.text ?? null;
}

/** Вердикт + администратор, который его вынес (автор поста со словом «Вердикт»). */
export function extractVerdictInfo(posts: ThreadPost[]): { text: string; author: string | null } | null {
  for (const post of posts) {
    const vm = post.text.match(/вердикт[:\s]*([\s\S]{10,600})/i);
    if (vm) return { text: vm[1].trim().slice(0, 500), author: post.author };
  }
  return null;
}
