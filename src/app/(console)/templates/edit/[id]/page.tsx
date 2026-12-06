import type { Metadata } from 'next';
import { TemplateEditorV2 as TemplateEditor } from '../../_components/editor/TemplateEditorV2';

export const metadata: Metadata = { title: 'Şablonu düzenle' };

export default async function Page({ params, searchParams }: PageProps<'/templates/edit/[id]'>) {
  const { id } = await params;
  const { start } = await searchParams;
  return <TemplateEditor id={id} startVisual={start === 'visual'} />;
}
