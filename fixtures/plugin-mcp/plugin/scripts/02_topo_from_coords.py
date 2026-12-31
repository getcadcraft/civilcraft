# Topography from coordinates (fixture script for ТЗ-007 tests)
import math

def build(points_file, units="m", crs=None, smooth=0):
    """Return control numbers for a TIN built from a CSV of survey coordinates."""
    return {"units": units, "crs": crs, "pointCount": 4, "elevationM": 12.34, "volumeM3": 0.0}
