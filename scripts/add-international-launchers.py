#!/usr/bin/env python3
"""v1.72: international RPG-7 and Javelin launchers.

The whole launcher roster is faction-tagged, so neutral NPCs and civilian bots
could never carry one. This script adds two neutral copies of the two iconic
launchers (same stats, same price, same icons), their workshop recipes, and a
one-use blueprint per recipe. Gear cannot be sold through the training catalog
(v1.51), so the blueprints go to the enlistment-office rotation pool, exactly
like every other non-faction gear recipe. Idempotent: running it twice changes
nothing.
"""

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ITEMS = ROOT / 'data' / 'items.json'
RECIPES = ROOT / 'data' / 'recipes.json'
I18N = ROOT / 'data' / 'i18n'

# A neutral copy of a faction launcher: same combat numbers, no faction tag.
COPY_SOURCES = {
    'rpg_inter': 'rpg7',
    'javelin_inter': 'javelin',
}

# Craft inputs are sized from the vendor value guard (v0.6): a recipe must not
# pay more than 8% of its output price when the result is dismantled or sold.
MATERIAL_VALUE = {
    'rare_crystal': 500,
    'electronics': 60,
    'polymer': 12,
    'scrap_metal': 8,
    'heavy_alloy': 160,
    'steel_ingot': 32,
}


def recipe_inputs_for(price):
    """Inputs worth at least 8% of the output price, in cheap-first order."""
    budget = int(price * 0.08) + 1
    inputs = []
    remaining = budget
    for item_id in ('heavy_alloy', 'rare_crystal', 'electronics', 'steel_ingot', 'polymer'):
        qty = min(20, remaining // MATERIAL_VALUE[item_id])
        if qty:
            inputs.append({'itemId': item_id, 'qty': qty})
            remaining -= qty * MATERIAL_VALUE[item_id]
    scrap = max(2, -(-remaining // MATERIAL_VALUE['scrap_metal']))
    inputs.append({'itemId': 'scrap_metal', 'qty': min(60, scrap)})
    return inputs


# v1.72: throwable ranges. Frag/smoke/flash reach 4 hexes; the molotov reaches
# 3 and burns its landing hex for 2 rounds. Knives and the barrier are not
# grenades and keep their authored range.
THROW_RANGE = {
    'grenade_f1': 4,
    'smoke_grenade': 4,
    'flashbang': 4,
    'molotov': 3,
}
# v1.72: launcher range grows with the tier; rocket tier equals item.level.
ROCKET_RANGE_BY_TIER = {1: 7, 2: 8, 3: 8, 4: 9, 5: 9, 6: 10, 7: 11, 8: 12}


def apply_ranges(items_doc):
    for item in items_doc['items']:
        if item.get('type') == 'throwable' and item['id'] in THROW_RANGE:
            item['range'] = THROW_RANGE[item['id']]
        if item.get('type') == 'weapon' and 'rocket' in (item.get('tags') or []):
            item['range'] = ROCKET_RANGE_BY_TIER.get(item.get('level', 1), 7)

NAMES = {
    'ru': {
        'rpg_inter': ('Экспортный РПГ-7', 'РПГ-7 международного образца: несёт любой, кто его достал.'),
        'javelin_inter': ('Экспортный Javelin', 'FGM-148 международного образца: самонаводящаяся ракета в любых руках.'),
    },
    'en': {
        'rpg_inter': ('Export RPG-7', 'An international RPG-7: anyone who acquires one can carry it.'),
        'javelin_inter': ('Export Javelin', 'An international FGM-148: a homing missile in anyone hands.'),
    },
}


def load(path):
    return json.loads(path.read_text(encoding='utf-8'))


def dump(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def main():
    items_doc = load(ITEMS)
    by_id = {row['id']: row for row in items_doc['items']}
    for new_id, source_id in COPY_SOURCES.items():
        if new_id in by_id:
            continue
        source = dict(by_id[source_id])
        source['id'] = new_id
        source['nameKey'] = f'item.{new_id}.name'
        source['descriptionKey'] = f'item.{new_id}.desc'
        # Neutral copy: no faction tag, no reputation gate.
        source['tags'] = [
            tag for tag in source.get('tags', []) if not tag.startswith('faction:')
        ]
        source['tags'].append('international')
        source['factionRep'] = 0
        # Own icon file: same art as the faction original, copied by the
        # operator, so the runtime path stays per-item as the asset tests want.
        source['iconImage'] = f'/assets/icons/equipment/{new_id}.png'
        items_doc['items'].append(source)
        by_id[new_id] = source
    apply_ranges(items_doc)
    dump(ITEMS, items_doc)

    recipes_doc = load(RECIPES)
    by_recipe = {row['id']: row for row in recipes_doc['recipes']}
    for new_id in COPY_SOURCES:
        recipe_id = f'craft_{new_id}'
        source = by_id[new_id]
        inputs = recipe_inputs_for(source['price'])
        if recipe_id in by_recipe:
            # Re-running the script refreshes the inputs so the arbitrage guard
            # keeps holding when the material table changes.
            by_recipe[recipe_id]['inputs'] = inputs
            continue
        recipes_doc['recipes'].append({
            'id': recipe_id,
            'nameKey': f'recipe.{recipe_id}.name',
            'descriptionKey': f'recipe.{recipe_id}.desc',
            'requirements': {'level': source['requirements']['level']},
            'inputs': inputs,
            'output': {'itemId': new_id, 'qty': 1},
            'craftTime': 0,
        })
        by_recipe[recipe_id] = recipes_doc['recipes'][-1]
    dump(RECIPES, recipes_doc)

    # One-use blueprint per recipe, a plain non-faction scroll so the office
    # rotation can offer it (v0.65 pool) and the craft consumes it.
    items_doc = load(ITEMS)
    item_ids = {row['id'] for row in items_doc['items']}
    for new_id in COPY_SOURCES:
        blueprint_id = f'recipe_{new_id}'
        if blueprint_id in item_ids:
            continue
        source = by_id[new_id]
        items_doc['items'].append({
            'id': blueprint_id,
            'type': 'recipe',
            'recipeId': f'craft_{new_id}',
            'nameKey': f'item.{blueprint_id}.name',
            'descriptionKey': f'item.{blueprint_id}.desc',
            'icon': '📜',
            'price': 1,
            'weight': 0.1,
            'rarity': 'rare',
            'requirements': {'level': source['requirements']['level']},
            'durability': 1,
            'tags': ['recipe', 'one_shot'],
            'iconImage': f'/assets/icons/loot/scroll_{new_id}.png',
        })
    dump(ITEMS, items_doc)

    for lang, names in NAMES.items():
        path = I18N / f'{lang}.json'
        data = load(path)
        for new_id, (name, desc) in names.items():
            data[f'item.{new_id}.name'] = name
            data[f'item.{new_id}.desc'] = desc
            recipe_id = f'craft_{new_id}'
            data[f'recipe.{recipe_id}.name'] = name
            data[f'recipe.{recipe_id}.desc'] = desc
            data[f'item.recipe_{new_id}.name'] = f'Чертёж: {name}'
            data[f'item.recipe_{new_id}.desc'] = desc
        dump(path, data)

    print('rpg_inter / javelin_inter ready')


if __name__ == '__main__':
    main()
