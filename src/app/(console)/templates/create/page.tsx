import type { Metadata } from 'next';
import { TemplateCreate } from '../_components/editor/TemplateCreate';

export const metadata: Metadata = { title: 'Yeni şablon' };

export default function Page() {
  return <TemplateCreate />;
}
