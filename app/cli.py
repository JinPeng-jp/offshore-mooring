"""Batch experiments: python3 -m app.cli --seeds 2026,2027 --compare."""
import argparse
import json
from pathlib import Path
from .simulation import simulate
from .server import code_digest


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--seeds', default='2026')
    p.add_argument('--config', type=Path)
    p.add_argument('--compare', action='store_true')
    p.add_argument('--output', type=Path, default=Path('artifacts/batch'))
    args = p.parse_args()
    cfg = json.loads(args.config.read_text()) if args.config else {}
    args.output.mkdir(parents=True, exist_ok=True)
    rows = []
    for seed in map(int, args.seeds.split(',')):
        for policy in (['geometry', 'tether_guard'] if args.compare else [cfg.get('policy', 'tether_guard')]):
            target = args.output / f'{seed}-{policy}.json'
            if target.exists():
                raise SystemExit(f'Refusing to overwrite {target}; choose a new --output directory')
            run = simulate({**cfg, 'seed': seed, 'policy': policy})
            run['code_digest'] = code_digest()
            target.write_text(json.dumps(run, ensure_ascii=False))
            row = dict(seed=seed, policy=policy, status=run['status'], **run['metrics'])
            rows.append(row)
            print(json.dumps(row, ensure_ascii=False), flush=True)
    (args.output / 'summary.json').write_text(json.dumps(rows, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
