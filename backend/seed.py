from sqlmodel import Session, select
from models import Alert, CommunityReport, RescueTeam, ResourceInventory, Shelter, utc_now


def seed_demo_data(session: Session) -> None:
    default_equipment = {
        "DEMO Team Alpha - Howrah Boat Unit": "Inflatable rescue boat, 8 life jackets, throw bags, VHF radio",
        "DEMO Team Bravo - Salt Lake Medical": "Trauma kit, oxygen cylinder, stretcher, ORS packs",
        "DEMO Team Charlie - Jadavpur Swiftwater": "Swiftwater boat, climbing ropes, harnesses, floodlights",
        "DEMO Team Delta - Behala Evacuation": "High-clearance truck, megaphones, dry rations, bottled water",
        "DEMO Team Echo - Ballygunge Dive & Aid": "Dive gear, rescue raft, AED defibrillator, medical kit",
    }

    existing_teams = session.exec(select(RescueTeam)).all()
    if not existing_teams:
        session.add_all(
            [
                RescueTeam(
                    name="DEMO Team Alpha - Howrah Boat Unit",
                    lat=22.5958,
                    lng=88.2636,
                    skills="boat,water-rescue",
                    equipment=default_equipment["DEMO Team Alpha - Howrah Boat Unit"],
                    capacity=6,
                    available=True,
                ),
                RescueTeam(
                    name="DEMO Team Bravo - Salt Lake Medical",
                    lat=22.5867,
                    lng=88.4171,
                    skills="medical,first-aid",
                    equipment=default_equipment["DEMO Team Bravo - Salt Lake Medical"],
                    capacity=4,
                    available=True,
                ),
                RescueTeam(
                    name="DEMO Team Charlie - Jadavpur Swiftwater",
                    lat=22.4989,
                    lng=88.3714,
                    skills="boat,rope-rescue",
                    equipment=default_equipment["DEMO Team Charlie - Jadavpur Swiftwater"],
                    capacity=5,
                    available=True,
                ),
                RescueTeam(
                    name="DEMO Team Delta - Behala Evacuation",
                    lat=22.5015,
                    lng=88.3204,
                    skills="evacuation,food-water",
                    equipment=default_equipment["DEMO Team Delta - Behala Evacuation"],
                    capacity=8,
                    available=True,
                ),
                RescueTeam(
                    name="DEMO Team Echo - Ballygunge Dive & Aid",
                    lat=22.5280,
                    lng=88.3659,
                    skills="diving,medical,boat",
                    equipment=default_equipment["DEMO Team Echo - Ballygunge Dive & Aid"],
                    capacity=5,
                    available=False,
                ),
            ]
        )
    else:
        for team in existing_teams:
            if not team.equipment and team.name in default_equipment:
                team.equipment = default_equipment[team.name]
                session.add(team)

    shelter_meta = {
        "DEMO Shelter - Salt Lake Stadium Relief Camp": {
            "location_label": "Salt Lake Sector III, Kolkata (DEMO)",
            "facilities": "Drinking water,First aid,Sleeping mats,Backup generator",
            "accessibility": "Wheelchair ramp,Ground-floor entry,Accessible restroom",
            "verified": True,
        },
        "DEMO Shelter - Howrah Indoor Hall": {
            "location_label": "Howrah Maidan, Kolkata (DEMO)",
            "facilities": "Drinking water,Restrooms,Family area,Covered hall",
            "accessibility": "Ground-floor entry",
            "verified": True,
        },
        "DEMO Shelter - Jadavpur Community Hall": {
            "location_label": "Jadavpur 8B, South Kolkata (DEMO)",
            "facilities": "Drinking water,Community kitchen,Phone charging",
            "accessibility": "Step access (ramp unavailable)",
            "verified": False,
        },
        "DEMO Shelter - Park Circus School Camp": {
            "location_label": "Park Circus, Central Kolkata (DEMO)",
            "facilities": "Drinking water,First aid,Restrooms,Child-friendly corner",
            "accessibility": "Wheelchair ramp,Accessible restroom",
            "verified": True,
        },
        "DEMO Shelter - Behala Civic Center": {
            "location_label": "Behala Chowrasta, South West Kolkata (DEMO)",
            "facilities": "Drinking water,Medical triage tent,Restrooms,Backup generator",
            "accessibility": "Wheelchair ramp,Ground-floor entry",
            "verified": True,
        },
    }

    now = utc_now()
    existing_shelters = session.exec(select(Shelter)).all()
    if not existing_shelters:
        session.add_all(
            [
                Shelter(
                    name="DEMO Shelter - Salt Lake Stadium Relief Camp",
                    lat=22.5689,
                    lng=88.4090,
                    capacity=250,
                    occupancy=90,
                    is_demo=True,
                    updated_at=now,
                    **shelter_meta["DEMO Shelter - Salt Lake Stadium Relief Camp"],
                ),
                Shelter(
                    name="DEMO Shelter - Howrah Indoor Hall",
                    lat=22.5830,
                    lng=88.3320,
                    capacity=150,
                    occupancy=65,
                    is_demo=True,
                    updated_at=now,
                    **shelter_meta["DEMO Shelter - Howrah Indoor Hall"],
                ),
                Shelter(
                    name="DEMO Shelter - Jadavpur Community Hall",
                    lat=22.4995,
                    lng=88.3680,
                    capacity=120,
                    occupancy=40,
                    is_demo=True,
                    updated_at=now,
                    **shelter_meta["DEMO Shelter - Jadavpur Community Hall"],
                ),
                Shelter(
                    name="DEMO Shelter - Park Circus School Camp",
                    lat=22.5435,
                    lng=88.3670,
                    capacity=180,
                    occupancy=110,
                    is_demo=True,
                    updated_at=now,
                    **shelter_meta["DEMO Shelter - Park Circus School Camp"],
                ),
                Shelter(
                    name="DEMO Shelter - Behala Civic Center",
                    lat=22.4980,
                    lng=88.3130,
                    capacity=140,
                    occupancy=55,
                    is_demo=True,
                    updated_at=now,
                    **shelter_meta["DEMO Shelter - Behala Civic Center"],
                ),
            ]
        )
    else:
        for shelter in existing_shelters:
            meta = shelter_meta.get(shelter.name)
            if meta:
                changed = False
                if not shelter.location_label:
                    shelter.location_label = meta["location_label"]
                    changed = True
                if not shelter.facilities:
                    shelter.facilities = meta["facilities"]
                    # Backfill verification status alongside initial metadata migration
                    shelter.verified = meta["verified"]
                    changed = True
                if not shelter.accessibility:
                    shelter.accessibility = meta["accessibility"]
                    changed = True
                if not shelter.updated_at:
                    shelter.updated_at = now
                    changed = True
                if not shelter.is_demo:
                    shelter.is_demo = True
                    changed = True
                if changed:
                    session.add(shelter)

    if not session.exec(select(Alert)).first():
        session.add_all(
            [
                Alert(
                    severity="high",
                    zone="Howrah & Hooghly Riverfront",
                    title="DEMO ALERT: High-tide waterlogging expected along low-lying ghats",
                    source="DEMO Advisory Feed",
                    issued_label="18 mins ago",
                    active=True,
                    is_demo=True,
                ),
                Alert(
                    severity="medium",
                    zone="Behala & Taratala",
                    title="DEMO ALERT: Heavy drainage congestion — avoid underpasses",
                    source="DEMO Advisory Feed",
                    issued_label="42 mins ago",
                    active=True,
                    is_demo=True,
                ),
                Alert(
                    severity="low",
                    zone="Salt Lake Sector V",
                    title="DEMO ALERT: Relief supply staging open at Stadium Gate 3",
                    source="DEMO Advisory Feed",
                    issued_label="1 hr ago",
                    active=True,
                    is_demo=True,
                ),
            ]
        )

    if not session.exec(select(CommunityReport)).first():
        session.add_all(
            [
                CommunityReport(
                    area="Park Circus Connector",
                    report_type="Road Blocked",
                    note="DEMO: Knee-deep water near bridge approach; unverified report — do not assume detour routes are safe.",
                    lat=22.5418,
                    lng=88.3745,
                    severity="medium",
                    verified=False,
                    is_demo=True,
                ),
                CommunityReport(
                    area="Jadavpur 8B Bus Stand",
                    report_type="Relief Point",
                    note="DEMO: Local volunteers distributing ORS packets and bottled water.",
                    lat=22.4955,
                    lng=88.3718,
                    severity="low",
                    verified=True,
                    is_demo=True,
                ),
                CommunityReport(
                    area="Howrah Maidan East",
                    report_type="Power Outage",
                    note="DEMO: Power shut off as precaution in Ward 14 lane; avoid submerged poles.",
                    lat=22.5848,
                    lng=88.3292,
                    severity="high",
                    verified=False,
                    is_demo=True,
                ),
            ]
        )

    resource_seed = [
        ResourceInventory(
            item="DEMO Inflatable Rescue Boats",
            category="Boats & Gear",
            warehouse="DEMO Hub — Howrah Riverfront Store",
            stock=6,
            min_threshold=8,
            unit="boats",
            is_demo=True,
        ),
        ResourceInventory(
            item="DEMO Life Jackets (Adult & Child)",
            category="Safety Gear",
            warehouse="DEMO Hub — Salt Lake Central Depot",
            stock=185,
            min_threshold=120,
            unit="pcs",
            is_demo=True,
        ),
        ResourceInventory(
            item="DEMO Trauma & First-Aid Kits",
            category="First-Aid Supplies",
            warehouse="DEMO Hub — Salt Lake Central Depot",
            stock=28,
            min_threshold=40,
            unit="kits",
            is_demo=True,
        ),
        ResourceInventory(
            item="DEMO Bottled Drinking Water (10L)",
            category="Drinking Water",
            warehouse="DEMO Hub — Behala Relief Warehouse",
            stock=420,
            min_threshold=250,
            unit="cans",
            is_demo=True,
        ),
        ResourceInventory(
            item="DEMO Ready-to-Eat Dry Rations",
            category="Food",
            warehouse="DEMO Hub — Behala Relief Warehouse",
            stock=140,
            min_threshold=200,
            unit="packs",
            is_demo=True,
        ),
        ResourceInventory(
            item="DEMO Solar Emergency Lanterns",
            category="Power & Comms",
            warehouse="DEMO Hub — Howrah Riverfront Store",
            stock=64,
            min_threshold=50,
            unit="units",
            is_demo=True,
        ),
        ResourceInventory(
            item="DEMO Water Purification Tablets",
            category="Drinking Water",
            warehouse="DEMO Hub — Salt Lake Central Depot",
            stock=95,
            min_threshold=100,
            unit="boxes",
            is_demo=True,
        ),
        ResourceInventory(
            item="DEMO Essential Medicine & ORS Packs",
            category="Medicine",
            warehouse="DEMO Hub — Salt Lake Central Depot",
            stock=35,
            min_threshold=60,
            unit="packs",
            is_demo=True,
        ),
        ResourceInventory(
            item="DEMO Thermal Relief Blankets",
            category="Blankets",
            warehouse="DEMO Hub — Behala Relief Warehouse",
            stock=220,
            min_threshold=150,
            unit="blankets",
            is_demo=True,
        ),
    ]

    existing_resources = session.exec(select(ResourceInventory)).all()
    if not existing_resources:
        session.add_all(resource_seed)
    else:
        existing_names = {r.item for r in existing_resources}
        category_upgrades = {
            "DEMO Trauma & First-Aid Kits": "First-Aid Supplies",
            "DEMO Bottled Drinking Water (10L)": "Drinking Water",
            "DEMO Ready-to-Eat Dry Rations": "Food",
            "DEMO Water Purification Tablets": "Drinking Water",
        }
        for row in existing_resources:
            if row.item in category_upgrades and row.category != category_upgrades[row.item]:
                row.category = category_upgrades[row.item]
                session.add(row)
        for item in resource_seed:
            if item.item not in existing_names:
                session.add(item)

    session.commit()
