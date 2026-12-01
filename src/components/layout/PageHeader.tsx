'use client';

import { PageHeader as SkylcnPageHeader, type PageHeaderProps } from '@skylab-kulubu/skylcn-ui';
import { useRecordTitle } from './RecordTitle';

/** skylcn's PageHeader; a text title also names the page in the breadcrumb row (RecordTitle). */
export function PageHeader(props: PageHeaderProps) {
  useRecordTitle(typeof props.title === 'string' ? props.title : undefined);
  return <SkylcnPageHeader {...props} />;
}
