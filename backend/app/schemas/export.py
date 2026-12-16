"""Pydantic schemas for data export endpoints."""

from typing import Any

from pydantic import BaseModel, ConfigDict, Field


class ExportRequest(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "examples": [
                {
                    "filename": "books-export",
                    "records": [
                        {
                            "title": "A Light in the Attic",
                            "price": "£51.77",
                            "rating": "Three",
                        }
                    ],
                }
            ]
        },
    )

    filename: str = Field(
        default="scrape-export",
        min_length=1,
        max_length=64,
        description="Base filename (without extension) for the downloaded file.",
    )
    records: list[dict[str, Any]] = Field(
        min_length=1,
        description="List of extracted JSON objects to export as JSON or CSV.",
    )
