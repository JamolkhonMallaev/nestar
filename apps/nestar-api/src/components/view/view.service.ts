import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, ObjectId } from 'mongoose';
import { View } from '../../libs/dto/view/view';
import { ViewInput } from '../../libs/dto/view/view.input';
import { T } from '../../libs/types/common';
import { OrdinaryInquiry } from '../../libs/dto/property/property.input';
import { Properties } from '../../libs/dto/property/property';
import { ViewGroup } from '../../libs/enums/view.enum';
import { lookupVisit } from '../../libs/config';

@Injectable()
export class ViewService {
	constructor(@InjectModel('View') private readonly viewModel: Model<View>) {}

	public async recordView(input: ViewInput): Promise<View | null> {
		const viewExist = await this.checkViewExistence(input);
		if (!viewExist) {
			console.log('- New View Insert -');
			return await this.viewModel.create(input);
		} else return null;
	}

	private async checkViewExistence(input: ViewInput): Promise<View> {
		const { memberId, viewRefId } = input;
		const search: T = { memberId: memberId, viewRefId: viewRefId }; // @ts-ignore
		return await this.viewModel.findOne(search).exec();
	}

	public async getVisitedProperties(memberId: ObjectId, input: OrdinaryInquiry): Promise<Properties> {
		const { page, limit } = input;
		// Only include property views belonging to this member.
		const match: T = { viewGroup: ViewGroup.PROPERTY, memberId: memberId };

		const data: T = await this.viewModel
			.aggregate([
				{ $match: match },
				// Show the most recently updated views first.
				{ $sort: { updatedAt: -1 } },
				{
					$lookup: {
						from: 'properties',
						localField: 'viewRefId',
						foreignField: '_id',
						as: 'visitedProperty', // Attach the property referenced by each view.
					},
				},
				{ $unwind: '$visitedProperty' }, // Flatten lookup results; missing properties are dropped.
				{
					$facet: {
						list: [
							// Paginate the properties returned in the list.
							{ $skip: (page - 1) * limit },
							{ $limit: limit },
							lookupVisit, // Add visit-related data to each property.
							{ $unwind: '$visitedProperty.memberData' },
						],
						// Count matched views independently of list pagination.
						metaCounter: [{ $count: 'total' }],
					},
				},
			])
			.exec();

		// Use the facet count and unwrap each row to its property document.
		const result: Properties = { list: [], metaCounter: data[0].metaCounter }; // @ts-ignore
		result.list = data[0].list.map((ele) => ele.visitedProperty);

		return result;
	}
}
