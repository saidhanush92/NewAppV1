export type NormalizedArticle = {
  url: string;
  title: string;
  summary?: string;
  source: string;
  publishedAt: Date;
  rawSource: 'newsapi';
};

export type NewsApiArticle = {
  source: { id: string | null; name: string };
  author: string | null;
  title: string | null;
  description: string | null;
  url: string | null;
  urlToImage: string | null;
  publishedAt: string | null;
  content: string | null;
};

export type NewsApiResponse = {
  status: string;
  totalResults?: number;
  articles: NewsApiArticle[];
  code?: string;
  message?: string;
};
