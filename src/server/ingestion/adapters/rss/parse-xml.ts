/**
 * Minimal RSS XML parser.
 * Parses an RSS 2.0 XML string into an RssFeed object.
 * No external dependencies — uses string/regex extraction only.
 */

import type { RssFeed, RssItem } from './types';
import { SchemaValidationFailed } from '@shared-types/errors';

const TRACKING_PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'fbclid', 'gclid'];

/**
 * Extracts the text content of the first matching XML tag.
 * Returns null when the tag is absent.
 */
function extractTag(xml: string, tag: string): string | null {
  const pattern = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = pattern.exec(xml);
  if (!match || match[1] === undefined) {
    return null;
  }
  return unescapeXml(match[1].trim());
}

/**
 * Splits the channel XML into individual <item> blocks.
 */
function extractItems(channelXml: string): string[] {
  const items: string[] = [];
  const pattern = /<item[^>]*>([\s\S]*?)<\/item>/gi;
  let match = pattern.exec(channelXml);
  while (match !== null) {
    if (match[1] !== undefined) {
      items.push(match[1]);
    }
    match = pattern.exec(channelXml);
  }
  return items;
}

function unescapeXml(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'");
}

/**
 * Strips UTM and ad-tracking query parameters from a URL.
 * Lowercases the hostname. Upgrades http to https.
 * Preserves path casing and non-tracking query params.
 */
export function canonicalizeUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return rawUrl;
  }

  // Upgrade scheme
  parsed.protocol = 'https:';

  // Lowercase hostname only
  parsed.hostname = parsed.hostname.toLowerCase();

  // Strip tracking params
  for (const param of TRACKING_PARAMS) {
    parsed.searchParams.delete(param);
  }

  // Remove trailing '?' when no params remain
  const result = parsed.toString();
  return result;
}

/**
 * Parses an RSS 2.0 XML string into an RssFeed object.
 * Throws SchemaValidationFailed when the XML is not valid RSS.
 */
export function parseRssXml(xml: string): RssFeed {
  if (!xml || xml.trim() === '') {
    throw new SchemaValidationFailed('Empty RSS response body');
  }

  // Must contain a <channel> element
  const channelMatch = /<channel[^>]*>([\s\S]*?)<\/channel>/i.exec(xml);
  if (!channelMatch || channelMatch[1] === undefined) {
    // Not valid RSS — check if it's XML at all
    if (xml.trim().startsWith('<')) {
      throw new SchemaValidationFailed('XML does not contain an RSS <channel> element');
    }
    throw new SchemaValidationFailed('Response body is not valid XML or RSS');
  }

  const channelXml = channelMatch[1];

  const channelTitle = extractTag(channelXml, 'title') ?? undefined;
  const channelLink = extractTag(channelXml, 'link') ?? undefined;
  const channelDescription = extractTag(channelXml, 'description') ?? undefined;

  const itemBlocks = extractItems(channelXml);
  const items: RssItem[] = itemBlocks.map((block) => ({
    title: extractTag(block, 'title'),
    link: extractTag(block, 'link'),
    description: extractTag(block, 'description'),
    pubDate: extractTag(block, 'pubDate'),
    guid: extractTag(block, 'guid'),
  }));

  return {
    channel: {
      title: channelTitle,
      link: channelLink,
      description: channelDescription,
      item: items,
    },
  };
}
