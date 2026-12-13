import { useLayoutEffect, useRef } from 'react';
import { ChevronRight, Play } from 'lucide-react';
import { Button } from '../../../components/ui/button';
import { groups, type Category, type Sample } from './catalog';

export function Atlas({ group, change, entries, watch, reduced, last }: {
  group: Category; last?: string; change: (group?: Category) => void; entries: Sample[];
  watch: (index: number, continuous?: boolean) => void; reduced: boolean;
}) {
  const activeGroup = useRef<HTMLButtonElement>(null);
  const recent = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => {
    activeGroup.current?.scrollIntoView({ block: 'nearest' });
    recent.current?.scrollIntoView({ block: 'nearest' });
  }, [group, last]);
  return <>
    <div className="vn-play-all"><Button onClick={() => change()}>返回剧情鉴赏</Button>
      <p>{reduced ? '已开启减少动态效果，部分演出将直接显示终态。' : '单独试播或按组连播。部分演出含闪光和画面晃动。'}</p>
      <Button onClick={() => watch(0,true)}><Play />本组连播</Button></div>
    <div className="vn-atlas">
      <div className="vn-groups">{groups.map((key,i) => <Button data-group={key} ref={key === group ? activeGroup : undefined} aria-pressed={key === group} key={key} onClick={() => change(key)}>
        <small>0{i+1}</small>{key}</Button>)}</div>
      <div className="vn-presets vn-scroll" key={group}>{entries.map(({ name, code },i) => <Button key={code} data-preset={code}
        aria-current={code === last ? true : undefined} ref={code === last ? recent : undefined} onClick={() => watch(i)}>
        <span>{name}<small>{code}</small></span><ChevronRight /></Button>)}</div>
    </div>
  </>;
}
