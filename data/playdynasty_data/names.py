def short_name(full_name: str) -> str:
    """'Tom Brady' -> 'T. Brady'. Single names are returned unchanged."""
    parts = full_name.split()
    if len(parts) < 2:
        return " ".join(parts)
    return f"{parts[0][0]}. {' '.join(parts[1:])}"
