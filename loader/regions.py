"""Discogs country name -> TabCrate region. Countries not listed fall into "Other".
To add or move a country, edit this table."""

REGIONS = {
    "US": ["US"],
    "Canada": ["Canada"],
    "UK & Ireland": ["UK", "Ireland"],
    "Europe": [
        "Germany", "France", "Italy", "Netherlands", "Belgium", "Spain", "Portugal", "Sweden", "Norway",
        "Denmark", "Finland", "Iceland", "Switzerland", "Austria", "Poland", "Czechoslovakia", "Czech Republic",
        "Hungary", "Greece", "Yugoslavia", "Romania", "Bulgaria", "USSR", "Russia", "Ukraine", "Turkey",
        "Europe", "German Democratic Republic (GDR)", "Luxembourg", "Serbia", "Croatia", "Slovenia",
        "Slovakia", "Estonia", "Latvia", "Lithuania", "Benelux", "Scandinavia", "UK & Europe",
    ],
    "Japan": ["Japan"],
    "Asia": [
        "South Korea", "Korea", "Taiwan", "Hong Kong", "China", "Thailand", "Indonesia", "Malaysia",
        "Singapore", "Philippines", "Vietnam", "India", "Pakistan", "Iran", "Lebanon", "Israel", "Asia",
        "Afghanistan", "Bangladesh", "Sri Lanka", "Cambodia", "Iraq", "Syria", "Egypt",
    ],
    "Brazil": ["Brazil"],
    "Latin America": [
        "Mexico", "Argentina", "Chile", "Colombia", "Peru", "Venezuela", "Uruguay", "Ecuador", "Bolivia",
        "Paraguay", "Cuba", "Puerto Rico", "Panama", "Costa Rica", "Guatemala", "Dominican Republic",
        "El Salvador", "Honduras", "Nicaragua", "Central America", "South America",
    ],
    "Caribbean": [
        "Jamaica", "Trinidad & Tobago", "Barbados", "Haiti", "Bahamas", "Guadeloupe", "Martinique",
        "Grenada", "Antigua & Barbuda", "Saint Lucia", "Dominica", "Suriname", "Guyana",
    ],
    "Africa": [
        "Nigeria", "Ghana", "South Africa", "Kenya", "Ethiopia", "Senegal", "Mali", "Ivory Coast",
        "Côte d'Ivoire", "Cameroon", "Congo", "Zaire", "Zimbabwe", "Zambia", "Tanzania", "Uganda", "Benin",
        "Togo", "Guinea", "Burkina Faso", "Madagascar", "Morocco", "Algeria", "Tunisia", "Angola",
        "Mozambique", "Cape Verde", "Sierra Leone", "Liberia", "Gambia", "Sudan", "Africa",
    ],
    "Oceania": ["Australia", "New Zealand", "Australasia", "Australia & New Zealand"],
}

_LOOKUP = {country: region for region, countries in REGIONS.items() for country in countries}


def region_for(country: str | None) -> str | None:
    if not country:
        return None
    return _LOOKUP.get(country.strip(), "Other")
