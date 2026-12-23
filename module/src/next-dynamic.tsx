import { lazy, Suspense, type ComponentType } from 'react';

/** `next/dynamic` in the module's build, as far as the screens use it: a part that is loaded when it is first drawn. */
export default function dynamic<Props extends object>(
  load: () => Promise<{ default: ComponentType<Props> }>,
  { loading: Loading }: { ssr?: false; loading?: ComponentType } = {},
): ComponentType<Props> {
  const Part = lazy(load);
  return function Dynamic(props: Props) {
    return (
      <Suspense fallback={Loading ? <Loading /> : null}>
        <Part {...props} />
      </Suspense>
    );
  };
}
