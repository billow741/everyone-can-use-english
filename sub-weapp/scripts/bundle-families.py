#!/usr/bin/env python3
"""
Batch 0 bundler for SunnyBridge WeChat Mini Program v6.
Extracts the 82 phonics families from enjoy/src/renderer/components/phonics/family-sample.tsx
and pairs each of the 309 words with verified Chinese glosses and LDOCE5 IPA.
Never fabricates missing entries; prints exact audit & missing lists.
"""

import json
import os
import re
import sqlite3

ROOT = "/home/billow/enjoy-build"
FAMILY_SAMPLE_PATH = os.path.join(ROOT, "enjoy/src/renderer/components/phonics/family-sample.tsx")
CHILD_VISUALS_PATH = os.path.join(ROOT, "enjoy/src/renderer/lib/phonics-child-visuals.ts")
ROUTE_CONFIG_PATH = os.path.join(ROOT, "enjoy/src/renderer/lib/phonics-route-config.ts")
EXISTING_FAMILIES_PATH = os.path.join(ROOT, "sub-weapp/src/utils/phonicsFamilies.js")
OXFORD_DICT_PATH = os.path.join(ROOT, "enjoy/assets/oxford_dict.json")
LDOCE_PRON_PATH = "/home/billow/ldoce5/ldoce5_pron.tsv"
LDOCE_WORDS_PATH = "/home/billow/ldoce5/ldoce5_words.tsv"
LDOCE_TSV_PATH = "/home/billow/ldoce5/ldoce5.tsv"
LDOCE_SQLITE_PATH = "/home/billow/ldoce5/ldoce5.sqlite"
AUDIO_DELIVERY_PATH = "/home/billow/phonics-stages-7-8-9/AUDIO-DELIVERY-2026-12-07.md"
OUT_JSON_PATH = os.path.join(ROOT, "sub-weapp/src/data/family-directory.json")

# Verified rime IPA table for the 42 old families (LDOCE5 US / PHONEME_ID consistent)
OLD_RIME_IPA = {
    "am": "/æm/", "at": "/æt/", "an": "/æn/", "ap": "/æp/", "ad": "/æd/", "ag": "/æɡ/",
    "it": "/ɪt/", "ip": "/ɪp/", "in": "/ɪn/", "ig": "/ɪɡ/", "id": "/ɪd/", "ix": "/ɪks/",
    "ot": "/ɑːt/", "op": "/ɑːp/", "og": "/ɑːɡ/", "ob": "/ɑːb/", "ox": "/ɑːks/",
    "et": "/et/", "en": "/en/", "ed": "/ed/", "eg": "/eɡ/",
    "un": "/ʌn/", "ut": "/ʌt/", "ug": "/ʌɡ/", "ub": "/ʌb/", "um": "/ʌm/",
    "ack": "/æk/", "ick": "/ɪk/", "ock": "/ɑːk/", "uck": "/ʌk/",
    "ing": "/ɪŋ/", "ang": "/æŋ/", "ong": "/ɒːŋ/", "ung": "/ʌŋ/",
    "ish": "/ɪʃ/", "ash": "/æʃ/", "ath": "/æθ/", "atch": "/ætʃ/", "itch": "/ɪtʃ/",
    "ink": "/ɪŋk/", "ank": "/æŋk/", "unk": "/ʌŋk/",
}


# Manual IPA overrides for words missing from LDOCE5 (reviewed, do not remove).
# rose: no PRON in ldoce5.sqlite (id 47448, cross-ref only) and no pron.tsv row;
# /roʊz/ approved by Roger 2026-12-08, consistent with siblings nose/pose/hose /oʊz/.
IPA_OVERRIDES = {
    "rose": "/roʊz/",
}


def parse_new_rime_ipa():
    ipa_map = {}
    with open(AUDIO_DELIVERY_PATH, "r", encoding="utf-8") as f:
        for line in f:
            m = re.match(r"^\|\s*([a-z]+)-v2\.mp3\s*\|\s*([^|\s]+)\s*\|", line)
            if m:
                ipa_map[m.group(1)] = f"/{m.group(2)}/"
    return ipa_map


def parse_family_sample():
    with open(FAMILY_SAMPLE_PATH, "r", encoding="utf-8") as f:
        src = f.read()

    fam_blocks = dict(re.findall(r"const (\w+_FAMILY): FamilyConfig = (\{.*?\n\});", src, re.S))
    fam_arr_m = re.search(r"const FAMILIES: FamilyConfig\[\] = \[(.*?)\];", src, re.S)
    fam_order = re.findall(r"(\w+_FAMILY)", fam_arr_m.group(1))

    # Extract NEW_WORD_VISUALS (158 words from stages 7/8/9)
    nwv_m = re.search(r"const NEW_WORD_VISUALS:.*?=\s*\{(.*?)\n\};", src, re.S)
    new_zh = {}
    for m in re.finditer(r'(\w+):\s*\{\s*emoji:\s*"[^"]*",\s*labelZh:\s*"([^"]+)"\s*\}', nwv_m.group(1)):
        new_zh[m.group(1).lower()] = m.group(2)

    def extract_str(block, key):
        m = re.search(rf'\b{key}:\s*"([^"]*)"', block)
        return m.group(1) if m else ""

    def extract_str_arr(block, key):
        m = re.search(rf"\b{key}:\s*\[(.*?)\]", block, re.S)
        if not m:
            return []
        return re.findall(r'"([^"]*)"', m.group(1))

    def extract_words(block):
        m = re.search(r"\bwords:\s*\[(.*?)\n\s*\],", block, re.S)
        res = []
        for wm in re.finditer(r"\{(.*?)\}", m.group(1)):
            wb = wm.group(1)
            item = {
                "word": extract_str(wb, "word"),
                "onset": extract_str(wb, "onset"),
            }
            tail = extract_str(wb, "tail")
            if tail:
                item["tail"] = tail
            res.append(item)
        return res

    def extract_review_rounds(block):
        m = re.search(r"\breviewRounds:\s*\[(.*?)\n\s*\],", block, re.S)
        rounds = []
        for rm in re.finditer(r"\{(.*?)\}", m.group(1), re.S):
            rb = rm.group(1)
            rounds.append({
                "word": extract_str(rb, "word"),
                "onset": extract_str(rb, "onset"),
                "tiles": extract_str_arr(rb, "tiles"),
            })
        return rounds

    families = []
    for idx, name in enumerate(fam_order):
        block = fam_blocks[name]
        families.append({
            "_is_new": idx >= 42,
            "code": extract_str(block, "id"),
            "rime": extract_str(block, "rime"),
            "rimeLetters": extract_str_arr(block, "rimeLetters"),
            "group": extract_str(block, "group"),
            "badge": extract_str(block, "badge"),
            "blurb": extract_str(block, "blurb"),
            "words": extract_words(block),
            "listenOrder": extract_str_arr(block, "listenOrder"),
            "repeatWords": extract_str_arr(block, "repeatWords"),
            "reviewRounds": extract_review_rounds(block),
        })
    return families, new_zh


V5_VERIFIED_ZH = {
    "ram": "公羊", "jam": "果酱", "yam": "山药", "dam": "水坝",
    "sit": "坐", "hit": "击打", "bit": "一点", "pit": "坑",
    "hot": "热的", "pot": "锅", "dot": "圆点", "cot": "小床",
    "nut": "坚果", "cut": "切", "hut": "小屋", "but": "但是",
}


def load_kid_zh_sources():
    kid_zh = dict(V5_VERIFIED_ZH)
    with open(CHILD_VISUALS_PATH, "r", encoding="utf-8") as f:
        pcv = f.read()
    for m in re.finditer(r'^\s*(\w+):\s*\{\s*emoji:\s*"[^"]*",\s*labelZh:\s*"([^"]+)"', pcv, re.M):
        kid_zh.setdefault(m.group(1).lower(), m.group(2))

    # fin in phonics-route-config.ts
    with open(ROUTE_CONFIG_PATH, "r", encoding="utf-8") as f:
        prc = f.read()
    for m in re.finditer(r'word:\s*"([^"]+)",\s*\n\s*translation:\s*"([^"]+)"', prc):
        kid_zh.setdefault(m.group(1).lower(), m.group(2))

    return kid_zh



CORRECTIONS_PATH = os.path.join(ROOT, "sub-weapp/scripts/word-zh-corrections-104.json")


def load_zh_corrections():
    """Reviewed kid glosses (2026-12-08, word-zh-corrections-104.json).
    Highest priority: overrides kid-visual sources and dict fallback."""
    if not os.path.exists(CORRECTIONS_PATH):
        return {}
    with open(CORRECTIONS_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    return {r["word"].lower(): r["zh_new"] for r in data["rows"]}


def load_dict_zh_fallback():
    with open(OXFORD_DICT_PATH, "r", encoding="utf-8") as f:
        ox = json.load(f)
    ldoce_cn = {}
    with open(LDOCE_TSV_PATH, "r", encoding="utf-8") as f:
        next(f)
        for line in f:
            p = line.rstrip("\n").split("\t")
            if len(p) >= 9 and p[8].strip():
                w = p[0].strip().lower()
                if w not in ldoce_cn:
                    ldoce_cn[w] = p[8].strip()
    return ox, ldoce_cn


def extract_clean_dict_zh(wl, ox, ldoce_cn):
    raw_ox = ox.get(wl, ["", ""])[1]
    raw_ld = ldoce_cn.get(wl, "")
    if raw_ox:
        parts = [p.strip() for p in re.split(r"[;；]", raw_ox) if p.strip()]
        chosen_list = [p for p in parts if not p.startswith("[")]
        n_parts = [p for p in chosen_list if re.match(r"^n\.\s*", p)]
        pick = chosen_list[0] if chosen_list else parts[0]
        if pick.startswith(("vt. 装罐", "vt. 使", "vi. ")) and n_parts:
            pick = n_parts[0]
        pick = re.sub(
            r"^(?:vt\.& vi\.|vt\.|vi\.|v\.|n\.|adj\.|a\.|adv\.|num\.|prep\.|aux\.|conj\.|int\.)\s*",
            "",
            pick,
        )
        first_clause = re.split(r"[,，]", pick)[0].strip()
        first_clause = re.sub(r"^[（(][^）)]+[）)]\s*", "", first_clause).strip()
        if first_clause:
            return first_clause, "oxford_dict.json"
    if raw_ld:
        first_clause = re.split(r"[;；,，]", raw_ld)[0].strip()
        first_clause = re.sub(r"^〔[^〕]+〕\s*", "", first_clause).strip()
        return first_clause, "ldoce5.tsv"
    return "", ""


def load_ldoce5_ipa(target_words):
    def_to_words = {}
    with open(LDOCE_WORDS_PATH, "r", encoding="utf-8") as f:
        next(f)
        for line in f:
            p = line.rstrip("\n").split("\t")
            if len(p) >= 2:
                wl = p[0].strip().lower()
                if wl in target_words:
                    def_to_words.setdefault(p[1].strip(), set()).add(wl)

    pron_rows = {}
    with open(LDOCE_PRON_PATH, "r", encoding="utf-8") as f:
        next(f)
        for line in f:
            p = line.rstrip("\n").split("\t")
            if len(p) >= 4:
                did, key, uk, us = p[0].strip(), p[1].strip().lower(), p[2].strip(), p[3].strip()
                cands = set()
                if key in target_words:
                    cands.add(key)
                if did in def_to_words:
                    cands |= def_to_words[did]
                for wl in cands:
                    pron_rows.setdefault(wl, []).append((did, key, uk, us))

    # Special lookup in ldoce5.sqlite for words like 'sled' whose exact PRON is inside entry 50956
    sqlite_pron = {}
    conn = sqlite3.connect(LDOCE_SQLITE_PATH)
    cur = conn.cursor()
    cur.execute("SELECT definition FROM definitions WHERE id=50956")
    row = cur.fetchone()
    if row:
        m = re.findall(r'class="PRON">([^<]+)</span>', row[0])
        if "sled" in m:
            sqlite_pron["sled"] = "/sled/"
    conn.close()

    ipa_result = {}
    for wl in target_words:
        if wl in sqlite_pron:
            ipa_result[wl] = sqlite_pron[wl]
            continue
        rows = pron_rows.get(wl, [])
        exact = [r for r in rows if r[1] == wl]
        chosen = exact[0] if exact else (rows[0] if rows else None)
        if not chosen:
            continue
        _, key, uk, us = chosen
        # For sled, we handled via sqlite_pron; ensure we don't accept mismatched key like 'sledge'
        if key != wl and key != f"{wl}, the":
            continue
        raw = (us or uk).split(",")[0].strip()
        if raw:
            ipa_result[wl] = f"/{raw}/"
    return ipa_result


def main():
    families, new_zh = parse_family_sample()
    new_rime_ipa = parse_new_rime_ipa()
    kid_zh = load_kid_zh_sources()
    kid_zh.update(load_zh_corrections())
    ox, ldoce_cn = load_dict_zh_fallback()

    all_words = [w["word"].lower() for f in families for w in f["words"]]
    ldoce_ipa = load_ldoce5_ipa(set(all_words))
    ldoce_ipa.update(IPA_OVERRIDES)

    missing_ipa = []
    missing_kid_zh = []
    missing_all_zh = []
    dict_zh_used = []

    output_families = []
    for f in families:
        is_new = f.pop("_is_new")
        code = f["code"]
        f["ipa"] = new_rime_ipa.get(code) or OLD_RIME_IPA.get(code) or ""

        for wobj in f["words"]:
            w = wobj["word"]
            wl = w.lower()
            ipa = ldoce_ipa.get(wl, "")
            if not ipa:
                missing_ipa.append((code, w))
            wobj["ipa"] = ipa

            if is_new:
                zh = new_zh.get(wl, "")
                if not zh:
                    missing_kid_zh.append((code, w))
                    missing_all_zh.append((code, w))
            else:
                if wl in kid_zh:
                    zh = kid_zh[wl]
                else:
                    missing_kid_zh.append((code, w))
                    zh, src_name = extract_clean_dict_zh(wl, ox, ldoce_cn)
                    if zh:
                        dict_zh_used.append((code, w, zh, src_name))
                    else:
                        missing_all_zh.append((code, w))
            wobj["zh"] = zh

        output_families.append(f)

    os.makedirs(os.path.dirname(OUT_JSON_PATH), exist_ok=True)
    with open(OUT_JSON_PATH, "w", encoding="utf-8") as out:
        json.dump(output_families, out, ensure_ascii=False, separators=(",", ":"))

    byte_size = os.path.getsize(OUT_JSON_PATH)
    print(f"Wrote {OUT_JSON_PATH}: {len(output_families)} families, {len(all_words)} words, {byte_size} bytes")
    print(f"Missing IPA (LDOCE5): {len(missing_ipa)} -> {missing_ipa}")
    print(f"Missing kid-visual zh (PHONICS_WORD_VISUALS/phonicsFamilies/NEW_WORD_VISUALS): {len(missing_kid_zh)}/309")
    print(f"Fallback dict zh used (oxford_dict/ldoce5.tsv): {len(dict_zh_used)}")
    print(f"Missing ALL zh: {len(missing_all_zh)} -> {missing_all_zh}")


if __name__ == "__main__":
    main()
