def _n(value: float) -> str:
    return f"{int(round(value)):,}"


def stat_line(slot: str, row: dict) -> str:
    if slot == "QB":
        return f"{_n(row['passing_yards'])} YDS | {_n(row['passing_tds'])} TD | {_n(row['passing_interceptions'])} INT"
    if slot == "RB":
        return f"{_n(row['rushing_yards'])} RUSH YDS | {_n(row['total_tds'])} TD"
    if slot in ("WR", "TE"):
        return f"{_n(row['receptions'])} REC | {_n(row['receiving_yards'])} YDS | {_n(row['receiving_tds'])} TD"
    if slot == "OL":
        return f"{row['yards_per_carry']:.1f} YPC | {row['sack_rate'] * 100:.1f}% SACK RATE"
    if slot == "DST":
        return f"{_n(row['points_against'])} PTS ALLOWED | {_n(row['takeaways'])} TAKEAWAYS"
    if slot == "COACH":
        record = f"{row['coach_wins']}-{row['coach_losses']}" + (f"-{row['coach_ties']}" if row["coach_ties"] else "")
        diff = int(round(row["coach_points_for"] - row["coach_points_against"]))
        return f"{record} | {diff:+d} PT DIFF"
    raise ValueError(f"Unknown slot {slot!r}")
