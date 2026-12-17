# Gegenprobe des Kartenverfahrens aus dem Sprechtext von Folge 3 (Abschnitt 4), 10 Leute.
# Aufruf: python sims/santa-cards-check.py (Ausgabe wie results/03-secret-santa/karten.txt)
# Karten 1..n, oben = "das bist du", unten = "du beschenkst". Mischen, schneiden,
# obere Haelften einen Platz nach rechts (letzte nach vorn), Paare kleben, neu mischen,
# jeder nimmt eine Karte.
import random
from collections import Counter

random.seed(7)
n = 10
runs = 200000
own = 0
one_cycle = 0
mutual = 0
pair = Counter()
leak_adjacent = 0  # wie oft beschenkt jemand die Person, die die Nachbarkarte nahm (nach dem zweiten Mischen)
for _ in range(runs):
    line = list(range(n))
    random.shuffle(line)
    tops = [line[-1]] + line[:-1]  # obere Haelften einen Platz nach rechts
    cards = list(zip(tops, line))  # (du, du beschenkst)
    random.shuffle(cards)  # Paare kleben und neu mischen
    gives = {a: b for a, b in cards}
    own += any(a == b for a, b in cards)
    mutual += any(gives[gives[a]] == a for a in gives)
    # ein einziger Kreis?
    k, x = 0, 0
    while True:
        x = gives[x]
        k += 1
        if x == 0:
            break
    one_cycle += k == n
    for a, b in cards:
        pair[(a, b)] += 1
    # Leck: beschenkt der Nehmer von Platz i den Nehmer von Platz i+1?
    leak_adjacent += sum(1 for i in range(n) if cards[i][1] == cards[(i + 1) % n][0])
fair = runs / (n - 1)
vals = [pair[(a, b)] / fair for a in range(n) for b in range(n) if a != b]
print("Runden", runs)
print("eigener Name", own, "| ein Kreis", one_cycle, "| Paar gegenseitig", mutual)
print("seltenste/haeufigste Paarung (1 = fair): %.3f / %.3f" % (min(vals), max(vals)))
print("Nachbar-Treffer je Runde nach dem zweiten Mischen: %.3f (ohne zweites Mischen waeren es %d)" % (leak_adjacent / runs, n))
