using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace Backend.Migrations
{
    /// <inheritdoc />
    public partial class AddDailyDeliveryDriverOverride : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "OverrideDriverId",
                table: "DeliveryAssignments",
                type: "text",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_DeliveryAssignments_OverrideDriverId",
                table: "DeliveryAssignments",
                column: "OverrideDriverId");

            migrationBuilder.AddForeignKey(
                name: "FK_DeliveryAssignments_AspNetUsers_OverrideDriverId",
                table: "DeliveryAssignments",
                column: "OverrideDriverId",
                principalTable: "AspNetUsers",
                principalColumn: "Id",
                onDelete: ReferentialAction.SetNull);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropForeignKey(
                name: "FK_DeliveryAssignments_AspNetUsers_OverrideDriverId",
                table: "DeliveryAssignments");

            migrationBuilder.DropIndex(
                name: "IX_DeliveryAssignments_OverrideDriverId",
                table: "DeliveryAssignments");

            migrationBuilder.DropColumn(
                name: "OverrideDriverId",
                table: "DeliveryAssignments");
        }
    }
}
