export interface LookbookPost {
  id: string;
  title: string;
  slug: string;
  tag: string;
  coverImageUrl: string;
  excerpt: string;
  content: string;
  isPublished: boolean;
  publishedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminLookbookPostInput {
  title: string;
  slug?: string;
  tag: string;
  coverImageUrl: string;
  excerpt: string;
  content: string;
  isPublished: boolean;
}
